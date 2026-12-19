import { createHmac, timingSafeEqual } from "crypto";
import { createCashfreeClient } from "./client";
import type { VerifiedCashfreeWebhookEvent } from "./types";

if (typeof window !== "undefined") {
  throw new Error("Cashfree webhook verifier must only run on the server");
}

const MAX_WEBHOOK_AGE_MS = 5 * 60 * 1000;

function parseTimestampMs(rawTimestamp: string): number | null {
  const num = Number(rawTimestamp.trim());
  if (!Number.isFinite(num) || num <= 0) return null;
  // Support 10-digit Unix seconds or 13-digit Unix milliseconds
  return num < 1e12 ? num * 1000 : num;
}

/**
 * Verifies Cashfree webhook authenticity using the raw HTTP body, `x-webhook-timestamp`,
 * and `x-webhook-signature` via Cashfree's official `PGVerifyWebhookSignature` +
 * constant-time HMAC check and timestamp replay guard.
 */
export function verifyCashfreeWebhookSignature(params: {
  signature: string | null;
  timestamp: string | null;
  rawBody: string;
  enforceFreshTimestamp?: boolean;
}): { valid: boolean; reason?: string; event?: VerifiedCashfreeWebhookEvent } {
  const signature = params.signature?.trim() || "";
  const timestamp = params.timestamp?.trim() || "";

  if (!signature || !timestamp) {
    return { valid: false, reason: "Missing Cashfree webhook signature headers" };
  }

  const tsMs = parseTimestampMs(timestamp);
  if (tsMs === null) {
    return { valid: false, reason: "Malformed x-webhook-timestamp header" };
  }

  if (
    params.enforceFreshTimestamp !== false &&
    Math.abs(Date.now() - tsMs) > MAX_WEBHOOK_AGE_MS
  ) {
    return { valid: false, reason: "Webhook timestamp outside allowed window" };
  }

  const { cashfree, config } = createCashfreeClient();

  // Timing-safe comparison matching Cashfree's `timestamp + rawBody` Base64 HMAC-SHA256 spec
  const expectedSig = createHmac("sha256", config.clientSecret)
    .update(`${timestamp}${params.rawBody}`)
    .digest("base64");

  const sigBuf = Buffer.from(signature, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, reason: "Invalid Cashfree webhook signature" };
  }

  // Also invoke official SDK helper to obtain validated PGWebhookEvent
  let parsedEvent: Record<string, unknown>;
  try {
    const pgEvent = cashfree.PGVerifyWebhookSignature(
      signature,
      params.rawBody,
      timestamp
    );
    parsedEvent =
      pgEvent.object && typeof pgEvent.object === "object"
        ? (pgEvent.object as Record<string, unknown>)
        : (JSON.parse(params.rawBody) as Record<string, unknown>);
  } catch {
    return { valid: false, reason: "Cashfree SDK rejected webhook signature or JSON" };
  }

  const data =
    parsedEvent.data && typeof parsedEvent.data === "object"
      ? (parsedEvent.data as Record<string, unknown>)
      : {};
  const orderObj =
    data.order && typeof data.order === "object"
      ? (data.order as Record<string, unknown>)
      : {};
  const paymentObj =
    data.payment && typeof data.payment === "object"
      ? (data.payment as Record<string, unknown>)
      : {};

  const orderId =
    typeof orderObj.order_id === "string" ? orderObj.order_id.trim() : "";

  const rawCfOrderId = orderObj.cf_order_id;
  const cfOrderId =
    rawCfOrderId !== undefined && rawCfOrderId !== null && String(rawCfOrderId).trim()
      ? String(rawCfOrderId).trim()
      : null;

  const rawCfPaymentId = paymentObj.cf_payment_id;
  const cfPaymentId =
    rawCfPaymentId !== undefined && rawCfPaymentId !== null && String(rawCfPaymentId).trim()
      ? String(rawCfPaymentId).trim()
      : null;

  const paymentStatus =
    typeof paymentObj.payment_status === "string"
      ? paymentObj.payment_status.trim().toUpperCase()
      : null;

  const paymentAmountRaw = paymentObj.payment_amount;
  const paymentAmount =
    paymentAmountRaw !== undefined && paymentAmountRaw !== null && paymentAmountRaw !== ""
      ? Number(paymentAmountRaw)
      : null;

  const orderAmountRaw = orderObj.order_amount;
  const orderAmount =
    orderAmountRaw !== undefined && orderAmountRaw !== null && orderAmountRaw !== ""
      ? Number(orderAmountRaw)
      : null;

  const currencyRaw = paymentObj.payment_currency ?? orderObj.order_currency;
  const currency =
    typeof currencyRaw === "string" && currencyRaw.trim()
      ? currencyRaw.trim().toUpperCase()
      : null;

  const bankReference =
    typeof paymentObj.bank_reference === "string" && paymentObj.bank_reference.trim()
      ? paymentObj.bank_reference.trim()
      : null;

  const paymentMessage =
    typeof paymentObj.payment_message === "string" && paymentObj.payment_message.trim()
      ? paymentObj.payment_message.trim()
      : null;

  const eventType =
    typeof parsedEvent.type === "string" ? parsedEvent.type.trim().toUpperCase() : "";
  const eventTime =
    typeof parsedEvent.event_time === "string" ? parsedEvent.event_time : null;

  return {
    valid: true,
    event: {
      eventType,
      eventTime,
      orderId,
      cfOrderId,
      cfPaymentId,
      paymentStatus,
      paymentAmount: Number.isFinite(paymentAmount) ? paymentAmount : null,
      orderAmount: Number.isFinite(orderAmount) ? orderAmount : null,
      currency,
      bankReference,
      paymentMessage,
      raw: parsedEvent,
    },
  };
}
