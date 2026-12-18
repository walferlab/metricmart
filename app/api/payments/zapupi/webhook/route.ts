import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/SupabaseAdmin";
import {
  ORDER_ID_RE,
  isZapUpiEnvironmentAllowed,
  verifyAndReconcileZapUpiOrder,
} from "@/lib/payments/zapupi";

const MAX_WEBHOOK_BODY_BYTES = 16 * 1024; // 16 KB limit

function extractTrustedSourceIp(req: Request): string | null {
  // Only inspect proxy headers when explicitly running behind a trusted platform proxy
  if (process.env.ZAPUPI_TRUSTED_PROXY !== "true") {
    return null;
  }
  const realIp =
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip");
  return realIp ? realIp.trim() : null;
}

function isSourceIpAllowed(sourceIp: string | null): boolean {
  const allowlist = process.env.ZAPUPI_WEBHOOK_ALLOWED_IPS
    ?.split(",")
    .map((ip) => ip.trim())
    .filter(Boolean);

  if (!allowlist || allowlist.length === 0) {
    return true;
  }

  if (!sourceIp) {
    return false;
  }

  return allowlist.includes(sourceIp);
}

function parseFormEncoded(rawText: string): Record<string, unknown> {
  const params = new URLSearchParams(rawText);
  const out: Record<string, unknown> = {};
  for (const [key, value] of params.entries()) {
    out[key] = value;
  }
  return out;
}

export async function POST(req: Request) {
  const admin = createAdminClient();
  const sourceIp = extractTrustedSourceIp(req);

  if (!isSourceIpAllowed(sourceIp)) {
    return NextResponse.json(
      { error: "Forbidden webhook source" },
      { status: 403 }
    );
  }

  const contentType = (req.headers.get("content-type") || "").toLowerCase();
  const isJson = contentType.includes("application/json");
  const isForm = contentType.includes("application/x-www-form-urlencoded");

  if (!isJson && !isForm) {
    return NextResponse.json(
      { error: "Unsupported Content-Type" },
      { status: 415 }
    );
  }

  let rawText: string;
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
    rawText = new TextDecoder("utf-8", { fatal: true }).decode(rawBuffer);
  } catch {
    return NextResponse.json(
      { error: "Invalid request encoding" },
      { status: 400 }
    );
  }

  let payload: Record<string, unknown>;
  try {
    const parsed = isJson ? JSON.parse(rawText) : parseFormEncoded(rawText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Payload must be a JSON object");
    }
    payload = parsed as Record<string, unknown>;
  } catch {
    await admin.from("payment_webhook_events").insert({
      provider: "zapupi",
      order_id: "MALFORMED",
      dedupe_key: `zapupi:malformed:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
      processing_status: "invalid",
      processing_error: "Malformed JSON/form payload",
      source_ip: sourceIp,
      payload: { raw_preview: rawText.slice(0, 500) },
      processed: false,
    });
    return NextResponse.json(
      { error: "Malformed webhook payload" },
      { status: 400 }
    );
  }

  const orderId =
    typeof payload.order_id === "string" ? payload.order_id.trim() : "";
  const providerStatus =
    typeof payload.status === "string" ? payload.status.trim() : "";
  const txnId =
    typeof payload.txn_id === "string" && payload.txn_id.trim()
      ? payload.txn_id.trim()
      : null;
  const utr =
    typeof payload.utr === "string" && payload.utr.trim()
      ? payload.utr.trim()
      : null;
  const environment =
    typeof payload.environment === "string" && payload.environment.trim()
      ? payload.environment.trim()
      : null;

  const rawAmount =
    payload.pay_amount ?? payload.amount;
  const parsedAmount =
    rawAmount !== undefined && rawAmount !== null && rawAmount !== ""
      ? Number(rawAmount)
      : null;

  if (
    !orderId ||
    !ORDER_ID_RE.test(orderId) ||
    !providerStatus ||
    providerStatus.length > 32 ||
    (parsedAmount !== null && (!Number.isFinite(parsedAmount) || parsedAmount < 0))
  ) {
    await admin.from("payment_webhook_events").insert({
      provider: "zapupi",
      order_id: orderId || "MISSING",
      dedupe_key: `zapupi:invalid:${orderId || "missing"}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
      provider_status: providerStatus || null,
      txn_id: txnId,
      utr,
      amount: parsedAmount !== null && Number.isFinite(parsedAmount) ? parsedAmount : null,
      environment,
      source_ip: sourceIp,
      processing_status: "invalid",
      processing_error: "Missing or invalid required webhook fields",
      payload,
      processed: false,
    });
    return NextResponse.json(
      { error: "Invalid required webhook fields" },
      { status: 400 }
    );
  }

  const normalizedIncoming = providerStatus.toLowerCase();
  const dedupeKey = [
    "zapupi",
    orderId,
    normalizedIncoming,
    txnId ?? "",
    utr ?? "",
  ].join(":");

  // 1. Durably persist incoming event BEFORE running verification
  const { data: existingEvent } = await admin
    .from("payment_webhook_events")
    .select("id, processing_status")
    .eq("dedupe_key", dedupeKey)
    .maybeSingle();

  if (existingEvent && existingEvent.processing_status === "processed") {
    return NextResponse.json({
      ok: true,
      duplicate: true,
      status: "already_processed",
    });
  }

  let eventId = existingEvent?.id ?? null;
  if (!eventId) {
    const { data: inserted, error: insertEventErr } = await admin
      .from("payment_webhook_events")
      .insert({
        provider: "zapupi",
        order_id: orderId,
        dedupe_key: dedupeKey,
        provider_status: providerStatus,
        txn_id: txnId,
        utr,
        amount: parsedAmount,
        environment,
        source_ip: sourceIp,
        processing_status: "received",
        payload,
        processed: false,
      })
      .select("id")
      .maybeSingle();

    if (insertEventErr && insertEventErr.code === "23505") {
      // Concurrent duplicate delivery hit unique dedupe_key at the exact same millisecond
      return NextResponse.json({
        ok: true,
        duplicate: true,
        status: "concurrent_duplicate",
      });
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

  // 2. Database order matching (never trust remark or customer_mobile for ownership)
  const { data: tx } = await admin
    .from("payment_transactions")
    .select("id, order_id, status, sale_id, expected_amount, currency, provider_txn_id")
    .eq("order_id", orderId)
    .maybeSingle();

  if (!tx) {
    await updateEvent({
      processing_status: "invalid",
      processed: false,
      processing_error: "Unknown order_id",
    });
    return NextResponse.json({ ok: false, error: "Unknown order_id" }, { status: 404 });
  }

  if (!isZapUpiEnvironmentAllowed(environment)) {
    await updateEvent({
      processing_status: "invalid",
      processed: false,
      processing_error: `Disallowed webhook environment: ${environment}`,
    });
    return NextResponse.json(
      { ok: false, error: "Disallowed transaction environment" },
      { status: 403 }
    );
  }

  // Contradictory / duplicate state checks before contacting ZapUPI
  if (tx.status === "paid") {
    if (normalizedIncoming === "failed" || normalizedIncoming === "failure") {
      await updateEvent({
        processing_status: "contradictory",
        processed: false,
        processing_error: "Received failed webhook for already-paid transaction",
      });
      return NextResponse.json({
        ok: true,
        status: "paid",
        ignored: "contradictory_failed_event",
      });
    }

    await updateEvent({
      processing_status: "ignored_duplicate",
      processed: true,
      processing_error: null,
    });
    return NextResponse.json({
      ok: true,
      duplicate: true,
      status: "paid",
      saleId: tx.sale_id,
    });
  }

  if (tx.status === "failed" || tx.status === "expired" || tx.status === "refunded") {
    if (normalizedIncoming === "success" || normalizedIncoming === "completed") {
      await updateEvent({
        processing_status: "contradictory",
        processed: false,
        processing_error: `Received success webhook for terminal transaction (${tx.status})`,
      });
      return NextResponse.json({
        ok: true,
        status: tx.status,
        flagged: "contradictory_success_event",
      });
    }

    await updateEvent({
      processing_status: "ignored_duplicate",
      processed: true,
    });
    return NextResponse.json({ ok: true, status: tx.status });
  }

  // Pre-check webhook amount & txn_id consistency before upstream call
  if (
    parsedAmount !== null &&
    Math.abs(parsedAmount - Number(tx.expected_amount)) > 0.01
  ) {
    await updateEvent({
      processing_status: "invalid",
      processed: false,
      processing_error: `Webhook amount mismatch: expected ${tx.expected_amount}, got ${parsedAmount}`,
    });
    // Verify independently with ZapUPI rather than trusting spoofed amount
  }

  if (tx.provider_txn_id && txnId && tx.provider_txn_id !== txnId) {
    await updateEvent({
      processing_status: "contradictory",
      processed: false,
      processing_error: `Webhook txn_id conflict: expected ${tx.provider_txn_id}, got ${txnId}`,
    });
    return NextResponse.json(
      { ok: false, error: "Transaction ID conflict" },
      { status: 409 }
    );
  }

  // 3. Independent ZapUPI order-status verification (bounded at 4.5s for 10s webhook SLA)
  const outcome = await verifyAndReconcileZapUpiOrder(admin, orderId, {
    timeoutMs: 4500,
  });

  if (outcome.retryable) {
    await updateEvent({
      processing_status: "retry_pending",
      processed: false,
      processing_error: outcome.error ?? "Upstream order-status timed out; queued for retry",
      next_retry_at: new Date(Date.now() + 15_000).toISOString(),
    });
    return NextResponse.json(
      {
        ok: true,
        queued: true,
        status: "retry_pending",
      },
      { status: 202 }
    );
  }

  if (
    outcome.code === "AMOUNT_MISMATCH" ||
    outcome.code === "DISALLOWED_ENVIRONMENT" ||
    outcome.code === "ORDER_ID_MISMATCH" ||
    outcome.code === "CURRENCY_MISMATCH" ||
    outcome.code === "TXN_ID_CONFLICT"
  ) {
    await updateEvent({
      processing_status: "invalid",
      processed: false,
      processing_error: outcome.error ?? outcome.code,
    });
    return NextResponse.json(
      { ok: false, error: outcome.error ?? "Verification failed" },
      { status: 422 }
    );
  }

  await updateEvent({
    processing_status: "processed",
    processed: true,
    processing_error: null,
  });

  return NextResponse.json({
    ok: true,
    status: outcome.status,
    saleId: outcome.saleId,
    alreadyFulfilled: outcome.alreadyFulfilled,
  });
}
