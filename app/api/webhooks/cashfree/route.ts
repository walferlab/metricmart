import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/SupabaseAdmin";
import {
  ORDER_ID_RE,
  getCashfreePublicMode,
  verifyAndReconcileCashfreeOrder,
  verifyCashfreeWebhookSignature,
} from "@/lib/payments/cashfree";

const MAX_WEBHOOK_BODY_BYTES = 64 * 1024;

export async function POST(req: Request) {
  const admin = createAdminClient();

  const contentType = (req.headers.get("content-type") || "").toLowerCase();
  if (!contentType.includes("application/json")) {
    return NextResponse.json(
      { error: "Unsupported Content-Type" },
      { status: 415 }
    );
  }

  // Read exact raw UTF-8 body BEFORE parsing JSON (required by Cashfree signature spec)
  let rawBody: string;
  try {
    const rawBuffer = await req.arrayBuffer();
    if (rawBuffer.byteLength === 0) {
      return NextResponse.json(
        { error: "Empty webhook payload" },
        { status: 400 }
      );
    }
    if (rawBuffer.byteLength > MAX_WEBHOOK_BODY_BYTES) {
      return NextResponse.json(
        { error: "Webhook payload too large" },
        { status: 413 }
      );
    }
    rawBody = new TextDecoder("utf-8", { fatal: true }).decode(rawBuffer);
  } catch {
    return NextResponse.json(
      { error: "Invalid request encoding" },
      { status: 400 }
    );
  }

  const signature = req.headers.get("x-webhook-signature");
  const timestamp = req.headers.get("x-webhook-timestamp");
  const headerIdempotencyKey =
    req.headers.get("x-idempotency-key")?.trim() || null;

  let verification;
  try {
    verification = verifyCashfreeWebhookSignature({
      signature,
      timestamp,
      rawBody,
    });
  } catch {
    return NextResponse.json(
      { error: "Webhook configuration error" },
      { status: 500 }
    );
  }

  if (!verification.valid || !verification.event) {
    let previewOrderId = "UNVERIFIED";
    try {
      const rough = JSON.parse(rawBody) as {
        data?: { order?: { order_id?: string } };
      };
      if (rough?.data?.order?.order_id) {
        previewOrderId = String(rough.data.order.order_id).slice(0, 64);
      }
    } catch {
      // Non-JSON payload
    }

    await admin.from("payment_webhook_events").insert({
      provider: "cashfree",
      order_id: previewOrderId,
      dedupe_key: `cashfree:invalid:${previewOrderId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
      processing_status: "invalid",
      processing_error: verification.reason || "Invalid Cashfree webhook signature",
      webhook_idempotency_key: headerIdempotencyKey,
      payload: { raw_preview: rawBody.slice(0, 500) },
      processed: false,
    });

    return NextResponse.json(
      { error: verification.reason || "Invalid webhook signature" },
      { status: 401 }
    );
  }

  const event = verification.event;
  if (!event.orderId || !ORDER_ID_RE.test(event.orderId)) {
    await admin.from("payment_webhook_events").insert({
      provider: "cashfree",
      order_id: event.orderId || "MISSING",
      dedupe_key: `cashfree:invalid_order:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
      webhook_event_type: event.eventType,
      webhook_idempotency_key: headerIdempotencyKey,
      processing_status: "invalid",
      processing_error: "Missing or invalid order_id in verified webhook",
      payload: event.raw,
      processed: false,
    });
    return NextResponse.json({ error: "Invalid order_id" }, { status: 400 });
  }

  const dedupeKey = headerIdempotencyKey
    ? `cashfree:idem:${headerIdempotencyKey}`
    : [
        "cashfree",
        event.orderId,
        event.eventType,
        event.cfPaymentId ?? "",
        event.paymentStatus ?? "",
      ].join(":");

  // 1. Durably persist verified webhook event BEFORE running reconciliation
  const { data: existingEvent } = await admin
    .from("payment_webhook_events")
    .select("id, processing_status")
    .eq("dedupe_key", dedupeKey)
    .maybeSingle();

  if (existingEvent && existingEvent.processing_status === "processed") {
    return NextResponse.json({ status: "ok" });
  }

  let eventId = existingEvent?.id ?? null;
  if (!eventId) {
    const mode = getCashfreePublicMode();
    const { data: inserted, error: insertEventErr } = await admin
      .from("payment_webhook_events")
      .insert({
        provider: "cashfree",
        order_id: event.orderId,
        dedupe_key: dedupeKey,
        provider_status: event.paymentStatus || event.eventType,
        txn_id: event.cfPaymentId,
        cf_payment_id: event.cfPaymentId,
        utr: event.bankReference,
        amount: event.paymentAmount ?? event.orderAmount,
        environment: mode,
        webhook_event_type: event.eventType,
        webhook_idempotency_key: headerIdempotencyKey,
        processing_status: "received",
        payload: event.raw,
        processed: false,
      })
      .select("id")
      .maybeSingle();

    if (insertEventErr && insertEventErr.code === "23505") {
      return NextResponse.json({ status: "ok" });
    }
    eventId = inserted?.id ?? null;
  }

  const updateEvent = async (fields: {
    processing_status:
      | "processed"
      | "retry_pending"
      | "ignored_duplicate"
      | "contradictory"
      | "invalid";
    processed?: boolean;
    processing_error?: string | null;
    next_retry_at?: string | null;
  }) => {
    if (!eventId) return;
    await admin
      .from("payment_webhook_events")
      .update({
        processing_status: fields.processing_status,
        processed: fields.processed ?? false,
        processing_error: fields.processing_error ?? null,
        next_retry_at: fields.next_retry_at ?? null,
        ...(fields.processed ? { processed_at: new Date().toISOString() } : {}),
      })
      .eq("id", eventId);
  };

  // 2. Database order matching (never trust webhook metadata for purchase ownership)
  const { data: tx } = await admin
    .from("payment_transactions")
    .select(
      "id, order_id, provider, cf_order_id, status, sale_id, expected_amount, currency, provider_txn_id"
    )
    .eq("order_id", event.orderId)
    .maybeSingle();

  if (!tx) {
    await updateEvent({
      processing_status: "invalid",
      processed: false,
      processing_error: "Unknown order_id",
    });
    return NextResponse.json({ status: "ignored" }, { status: 404 });
  }

  if (tx.provider !== "cashfree") {
    await updateEvent({
      processing_status: "invalid",
      processed: false,
      processing_error: `Provider mismatch: order belongs to ${tx.provider}`,
    });
    return NextResponse.json({ status: "ignored" }, { status: 409 });
  }

  if (tx.cf_order_id && event.cfOrderId && tx.cf_order_id !== event.cfOrderId) {
    await updateEvent({
      processing_status: "contradictory",
      processed: false,
      processing_error: `cf_order_id mismatch: expected ${tx.cf_order_id}, got ${event.cfOrderId}`,
    });
    return NextResponse.json({ status: "ignored" }, { status: 409 });
  }

  if (event.currency && event.currency !== "INR") {
    await updateEvent({
      processing_status: "invalid",
      processed: false,
      processing_error: `Unsupported currency: ${event.currency}`,
    });
    return NextResponse.json({ status: "ignored" }, { status: 422 });
  }

  const isSuccessWebhook =
    event.eventType === "PAYMENT_SUCCESS_WEBHOOK" ||
    event.paymentStatus === "SUCCESS";
  const isFailureWebhook =
    event.eventType === "PAYMENT_FAILED_WEBHOOK" ||
    event.eventType === "PAYMENT_USER_DROPPED_WEBHOOK" ||
    event.paymentStatus === "FAILED" ||
    event.paymentStatus === "USER_DROPPED" ||
    event.paymentStatus === "CANCELLED";

  // State machine protections: never downgrade a paid transaction or revive terminal failure silently
  if (tx.status === "paid") {
    if (isFailureWebhook) {
      await updateEvent({
        processing_status: "contradictory",
        processed: false,
        processing_error:
          "Received failed webhook for already-paid transaction",
      });
      return NextResponse.json({ status: "ok" });
    }

    await updateEvent({
      processing_status: "ignored_duplicate",
      processed: true,
      processing_error: null,
    });
    return NextResponse.json({ status: "ok" });
  }

  if (tx.status === "failed" || tx.status === "expired" || tx.status === "refunded") {
    if (isSuccessWebhook) {
      await updateEvent({
        processing_status: "contradictory",
        processed: false,
        processing_error: `Received success webhook for terminal transaction (${tx.status})`,
      });
      return NextResponse.json({ status: "ok" });
    }

    await updateEvent({
      processing_status: "ignored_duplicate",
      processed: true,
    });
    return NextResponse.json({ status: "ok" });
  }

  const incomingAmount = event.orderAmount ?? event.paymentAmount;
  if (
    incomingAmount !== null &&
    Math.abs(incomingAmount - Number(tx.expected_amount)) > 0.01
  ) {
    await updateEvent({
      processing_status: "invalid",
      processed: false,
      processing_error: `Webhook amount mismatch: expected ${tx.expected_amount}, got ${incomingAmount}`,
    });
    return NextResponse.json({ status: "ignored" }, { status: 422 });
  }

  // 3. Independent Cashfree PG server verification (PGFetchOrder + PGOrderFetchPayments)
  const outcome = await verifyAndReconcileCashfreeOrder(admin, event.orderId, {
    timeoutMs: 4500,
  });

  if (outcome.retryable) {
    await updateEvent({
      processing_status: "retry_pending",
      processed: false,
      processing_error:
        outcome.error ?? "Cashfree verification timed out; queued for retry",
      next_retry_at: new Date(Date.now() + 15_000).toISOString(),
    });
    return NextResponse.json({ status: "ok" }, { status: 200 });
  }

  if (
    outcome.code === "AMOUNT_MISMATCH" ||
    outcome.code === "ORDER_ID_MISMATCH" ||
    outcome.code === "PROVIDER_ORDER_MISMATCH" ||
    outcome.code === "CURRENCY_MISMATCH" ||
    outcome.code === "TXN_ID_CONFLICT"
  ) {
    await updateEvent({
      processing_status: "invalid",
      processed: false,
      processing_error: outcome.error ?? outcome.code,
    });
    return NextResponse.json({ status: "ignored" }, { status: 422 });
  }

  await updateEvent({
    processing_status: "processed",
    processed: true,
    processing_error: null,
  });

  return NextResponse.json({ status: "ok" });
}
