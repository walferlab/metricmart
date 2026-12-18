import { createHash, randomBytes, timingSafeEqual } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { safeParseJsonResponse } from "./http";
import { sendServerPurchaseToGa4 } from "@/lib/analyticsServer";

if (typeof window !== "undefined") {
  throw new Error("ZapUPI payment service must only run on the server");
}

export type PaymentState =
  | "pending"
  | "processing"
  | "paid"
  | "failed"
  | "expired"
  | "refunded";

export type PaymentTransactionType = "product_purchase" | "wallet_deposit";

export interface AppliedCouponInfo {
  code: string;
  discountPercent: number;
  label: string;
}

export interface ComputedCheckoutPricing {
  product: {
    id: string;
    seller_id: string;
    title: string;
    price: number;
    discount: number;
  };
  basePrice: number;
  productDiscountPct: number;
  priceAfterProductDiscount: number;
  couponApplied: AppliedCouponInfo | null;
  discountAmount: number;
  finalAmount: number;
}

export interface ZapUpiCreateOrderResult {
  paymentUrl: string | null;
  payId: string | null;
  upiButton: string | null;
  paymentImageUrl: string | null;
  raw: Record<string, unknown>;
}

export interface ZapUpiOrderStatusResult {
  normalizedStatus: "paid" | "failed" | "pending";
  rawStatus: string;
  orderId: string | null;
  amount: number | null;
  payAmount: number | null;
  currency: string | null;
  txnId: string | null;
  utr: string | null;
  environment: string | null;
  isOrderNotFound?: boolean;
  errorMessage?: string | null;
  raw: Record<string, unknown>;
}

export interface ReconcileOrderOutcome {
  ok: boolean;
  status: PaymentState;
  saleId: string | null;
  alreadyFulfilled: boolean;
  code?: string;
  error?: string;
  retryable?: boolean;
}

export const ORDER_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
export const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_-]{8,128}$/;

export function getZapUpiConfig() {
  const zapKey = process.env.ZAPUPI_ZAP_KEY;
  const apiBase = (
    process.env.ZAPUPI_API_BASE || "https://pay.zapupi.com"
  ).replace(/\/+$/, "");
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/+$/, "");
  const webhookUrl =
    process.env.ZAPUPI_WEBHOOK_URL ||
    (appUrl ? `${appUrl}/api/payments/zapupi/webhook` : "");

  if (!zapKey) {
    throw new Error("ZAPUPI_ZAP_KEY is not configured");
  }

  return { zapKey, apiBase, appUrl, webhookUrl };
}

export function isZapUpiEnvironmentAllowed(
  environment: string | null | undefined
): boolean {
  if (!environment || !environment.trim()) {
    // Some ZapUPI endpoints omit environment; treat missing as non-test unless flagged
    return true;
  }

  const normalized = environment.trim().toLowerCase();
  const explicitAllow = process.env.ZAPUPI_ALLOWED_ENVIRONMENTS
    ?.split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  if (explicitAllow && explicitAllow.length > 0) {
    return explicitAllow.includes(normalized);
  }

  const isProd = process.env.NODE_ENV === "production";
  const allowTestInProd = process.env.ZAPUPI_ALLOW_TEST_ENV === "true";

  if (isProd && !allowTestInProd) {
    return ["cashier", "zappay", "live", "production", "prod"].includes(
      normalized
    );
  }

  return !["invalid"].includes(normalized);
}

export function isZapUpiTestTxnId(txnId: string | null | undefined): boolean {
  if (!txnId) return false;
  const isProd = process.env.NODE_ENV === "production";
  const allowTestInProd = process.env.ZAPUPI_ALLOW_TEST_ENV === "true";
  if (!isProd || allowTestInProd) return false;
  return txnId.trim().toUpperCase().startsWith("DUMMY");
}

export function generateUniqueOrderId(): string {
  // 96 bits of cryptographic entropy + millisecond timestamp
  const ts = Date.now().toString(36).toUpperCase();
  const rand = randomBytes(12).toString("hex").toUpperCase();
  return `MM${ts}${rand}`;
}

export function generateCheckoutToken(): { rawToken: string; tokenHash: string } {
  const rawToken = randomBytes(24).toString("hex");
  const tokenHash = hashCheckoutToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashCheckoutToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function verifyCheckoutTokenHash(
  rawToken: string | undefined,
  expectedHash: string | null | undefined
): boolean {
  if (!rawToken || !expectedHash) return false;
  const actualHash = hashCheckoutToken(rawToken);
  const a = Buffer.from(actualHash, "hex");
  const b = Buffer.from(expectedHash, "hex");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Authoritatively computes product price and coupon discount from DB records.
 * Never trusts price, seller ID, discount, or amount supplied by the browser.
 */
export async function computeCheckoutPricing(
  admin: SupabaseClient,
  productId: string,
  couponCode?: string | null
): Promise<ComputedCheckoutPricing> {
  const { data: product, error: productError } = await admin
    .from("products")
    .select("id, seller_id, title, price, discount, is_live")
    .eq("id", productId)
    .maybeSingle();

  if (productError || !product || !product.is_live) {
    throw Object.assign(new Error("Product not found"), { status: 404 });
  }

  const basePrice = Number(product.price);
  if (!Number.isFinite(basePrice) || basePrice <= 0) {
    throw Object.assign(new Error("Invalid product price"), { status: 422 });
  }

  const productDiscountPct = Math.min(
    100,
    Math.max(0, Number(product.discount) || 0)
  );
  const priceAfterProductDiscount =
    productDiscountPct > 0
      ? basePrice * (1 - productDiscountPct / 100)
      : basePrice;

  let finalAmount = priceAfterProductDiscount;
  let couponApplied: AppliedCouponInfo | null = null;

  if (couponCode?.trim()) {
    const normalizedCode = couponCode.trim().toUpperCase();

    const { data: coupon } = await admin
      .from("coupons")
      .select(
        "id, seller_id, discount_percentage, use_limit, min_apply_rate, times_used, is_active"
      )
      .ilike("coupon_code", normalizedCode)
      .maybeSingle();

    if (!coupon || coupon.is_active === false) {
      throw Object.assign(new Error("Invalid or inactive coupon code"), {
        status: 400,
      });
    }

    if (coupon.seller_id && coupon.seller_id !== product.seller_id) {
      throw Object.assign(
        new Error("Coupon is not valid for this product"),
        { status: 400 }
      );
    }

    const useLimit = Number(coupon.use_limit || 0);
    const timesUsed = Number(coupon.times_used || 0);
    const minApplyRate = Number(coupon.min_apply_rate || 0);
    const discountPct = Math.min(
      100,
      Math.max(0, Number(coupon.discount_percentage || 0))
    );

    if (useLimit > 0 && timesUsed >= useLimit) {
      throw Object.assign(
        new Error("This coupon has reached its usage limit"),
        { status: 400 }
      );
    }

    if (minApplyRate > 0 && priceAfterProductDiscount < minApplyRate) {
      throw Object.assign(
        new Error(`Minimum order of ₹${minApplyRate} required for this coupon`),
        { status: 400 }
      );
    }

    finalAmount = priceAfterProductDiscount * (1 - discountPct / 100);
    couponApplied = {
      code: normalizedCode,
      discountPercent: discountPct,
      label: `${discountPct}% off`,
    };
  }

  finalAmount = Math.max(0, Math.round(finalAmount * 100) / 100);
  if (finalAmount <= 0) {
    throw Object.assign(
      new Error("Final payable amount must be greater than ₹0"),
      { status: 422 }
    );
  }

  const roundedBase = Math.round(basePrice * 100) / 100;
  const roundedAfterProduct = Math.round(priceAfterProductDiscount * 100) / 100;
  const discountAmount = Math.max(
    0,
    Math.round((roundedBase - finalAmount) * 100) / 100
  );

  return {
    product: {
      id: product.id,
      seller_id: product.seller_id,
      title: product.title,
      price: roundedBase,
      discount: productDiscountPct,
    },
    basePrice: roundedBase,
    productDiscountPct,
    priceAfterProductDiscount: roundedAfterProduct,
    couponApplied,
    discountAmount,
    finalAmount,
  };
}

export async function createZapUpiOrder(params: {
  orderId: string;
  amount: number;
  remark: string;
  customerMobile?: string;
  redirectUrl?: string;
  webhookUrlOverride?: string;
  timeoutMs?: number;
}): Promise<ZapUpiCreateOrderResult> {
  const { zapKey, apiBase, webhookUrl } = getZapUpiConfig();
  const effectiveWebhookUrl = params.webhookUrlOverride || webhookUrl;

  const formattedAmount = Number.isInteger(params.amount)
    ? String(params.amount)
    : params.amount.toFixed(2);

  const payload: Record<string, unknown> = {
    zap_key: zapKey,
    order_id: params.orderId,
    amount: formattedAmount,
    remark: params.remark,
    ...(params.customerMobile ? { customer_mobile: params.customerMobile } : {}),
    ...(effectiveWebhookUrl ? { webhook_url: effectiveWebhookUrl } : {}),
    ...(params.redirectUrl
      ? {
          success_url: params.redirectUrl,
          failed_url: params.redirectUrl,
          timeout_url: params.redirectUrl,
        }
      : {}),
  };

  let res: Response;
  try {
    res = await fetch(`${apiBase}/api/create-order`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(params.timeoutMs ?? 8000),
    });
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    throw Object.assign(
      new Error(
        isTimeout
          ? "ZapUPI create-order request timed out"
          : "Network error contacting ZapUPI"
      ),
      { status: 504, isUncertainOutcome: true }
    );
  }

  const parsed = await safeParseJsonResponse<Record<string, unknown>>(res);
  const raw = parsed.data ?? {};

  const statusVal = raw.status;
  const isSuccess =
    !parsed.isNonJson &&
    (statusVal === true ||
      String(statusVal || "").toLowerCase() === "success" ||
      String(statusVal || "").toLowerCase() === "true");

  if (!res.ok || parsed.isNonJson || !isSuccess) {
    const errMsg =
      typeof raw.message === "string" && raw.message
        ? raw.message
        : parsed.isNonJson
          ? `ZapUPI create-order returned non-JSON response (${res.status})`
          : `ZapUPI create-order failed (${res.status})`;
    throw Object.assign(new Error(errMsg), {
      status: 502,
      raw,
      isUncertainOutcome: res.status >= 500,
    });
  }

  const paymentUrl =
    typeof raw.payment_url === "string" && raw.payment_url ? raw.payment_url : null;
  const payId =
    typeof raw.pay_id === "string" && raw.pay_id ? raw.pay_id : null;
  const upiButton =
    typeof raw.upi_button === "string" && raw.upi_button ? raw.upi_button : null;
  const paymentImageUrl =
    typeof raw.payment_image_url === "string" && raw.payment_image_url
      ? raw.payment_image_url
      : null;

  if (!paymentUrl && !payId) {
    throw Object.assign(
      new Error("ZapUPI did not return a payment URL or pay_id"),
      { status: 502, raw, isUncertainOutcome: true }
    );
  }

  return {
    paymentUrl,
    payId,
    upiButton,
    paymentImageUrl,
    raw,
  };
}

export async function fetchZapUpiOrderStatus(
  orderId: string,
  options: { timeoutMs?: number } = {}
): Promise<ZapUpiOrderStatusResult> {
  const { zapKey, apiBase } = getZapUpiConfig();

  let res: Response;
  try {
    res = await fetch(`${apiBase}/api/order-status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        zap_key: zapKey,
        order_id: orderId,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(options.timeoutMs ?? 6000),
    });
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    throw Object.assign(
      new Error(
        isTimeout
          ? "ZapUPI order-status request timed out"
          : "Network error contacting ZapUPI order-status"
      ),
      { status: 504, retryable: true }
    );
  }

  const parsed = await safeParseJsonResponse<Record<string, unknown>>(res);
  const raw = parsed.data ?? {};

  if (!res.ok || parsed.isNonJson) {
    const errMsg =
      typeof raw.message === "string" && raw.message
        ? raw.message
        : parsed.isNonJson
          ? `ZapUPI order-status returned non-JSON response (${res.status})`
          : `ZapUPI order-status failed (${res.status})`;
    throw Object.assign(new Error(errMsg), {
      status: 502,
      raw,
      retryable: res.status >= 500 || res.status === 429 || parsed.isNonJson,
    });
  }

  const hasNestedData = Boolean(
    raw.data && typeof raw.data === "object" && !Array.isArray(raw.data)
  );
  const nested = hasNestedData
    ? (raw.data as Record<string, unknown>)
    : raw;

  // Never fall back to outer API envelope `raw.status` (`"success"`) when `raw.data` exists
  const rawStatus = String(
    hasNestedData
      ? nested.status ?? nested.txn_status ?? nested.payment_status ?? "pending"
      : raw.status ?? raw.txn_status ?? raw.payment_status ?? "pending"
  ).trim();
  const lowered = rawStatus.toLowerCase();
  const errorMessage =
    typeof raw.message === "string" && raw.message.trim()
      ? raw.message.trim()
      : null;
  const isOrderNotFound =
    lowered === "error" &&
    Boolean(errorMessage && /not\s*found/i.test(errorMessage));

  let normalizedStatus: "paid" | "failed" | "pending" = "pending";
  if (lowered === "success" || lowered === "completed" || lowered === "paid") {
    normalizedStatus = "paid";
  } else if (
    lowered === "failed" ||
    lowered === "failure" ||
    lowered === "cancelled" ||
    lowered === "expired"
  ) {
    normalizedStatus = "failed";
  }

  const rawOrderId = nested.order_id ?? raw.order_id;
  const responseOrderId =
    typeof rawOrderId === "string" && rawOrderId.trim()
      ? rawOrderId.trim()
      : null;

  const rawAmount = nested.amount ?? raw.amount;
  const parsedAmount =
    rawAmount !== undefined && rawAmount !== null && rawAmount !== ""
      ? Number(rawAmount)
      : NaN;

  const rawPayAmount = nested.pay_amount ?? raw.pay_amount;
  const parsedPayAmount =
    rawPayAmount !== undefined && rawPayAmount !== null && rawPayAmount !== ""
      ? Number(rawPayAmount)
      : NaN;

  const rawCurrency = nested.currency ?? raw.currency;
  const currency =
    typeof rawCurrency === "string" && rawCurrency.trim()
      ? rawCurrency.trim().toUpperCase()
      : null;

  const txnId =
    typeof (nested.txn_id ?? raw.txn_id) === "string"
      ? String(nested.txn_id ?? raw.txn_id).trim() || null
      : null;

  const utr =
    typeof (nested.utr ?? raw.utr) === "string"
      ? String(nested.utr ?? raw.utr).trim() || null
      : null;

  const envVal = nested.environment ?? raw.environment;
  const environment =
    typeof envVal === "string" && envVal.trim() ? envVal.trim() : null;

  return {
    normalizedStatus,
    rawStatus,
    orderId: responseOrderId,
    amount: Number.isFinite(parsedAmount) ? parsedAmount : null,
    payAmount: Number.isFinite(parsedPayAmount) ? parsedPayAmount : null,
    currency,
    txnId,
    utr,
    environment,
    isOrderNotFound,
    errorMessage,
    raw,
  };
}

/**
 * Authoritatively verifies a ZapUPI transaction via `order-status` and advances
 * the database state machine atomically. Never trusts browser redirects or raw webhooks.
 */
export async function verifyAndReconcileZapUpiOrder(
  admin: SupabaseClient,
  orderId: string,
  options: { timeoutMs?: number } = {}
): Promise<ReconcileOrderOutcome> {
  const { data: tx, error: txError } = await admin
    .from("payment_transactions")
    .select(
      "id, order_id, transaction_type, product_id, coupon_code, ga_client_id, status, sale_id, expected_amount, currency, provider_txn_id, expires_at, reconcile_attempts"
    )
    .eq("order_id", orderId)
    .maybeSingle();

  if (txError || !tx) {
    return {
      ok: false,
      status: "failed",
      saleId: null,
      alreadyFulfilled: false,
      code: "NOT_FOUND",
      error: "Transaction not found",
    };
  }

  const currentStatus = tx.status as PaymentState;
  if (currentStatus === "paid") {
    return {
      ok: true,
      status: "paid",
      saleId: tx.sale_id,
      alreadyFulfilled: true,
    };
  }

  if (
    currentStatus === "failed" ||
    currentStatus === "expired" ||
    currentStatus === "refunded"
  ) {
    return {
      ok: false,
      status: currentStatus,
      saleId: tx.sale_id,
      alreadyFulfilled: false,
      code: "TERMINAL_STATE",
      error: `Transaction is ${currentStatus}`,
    };
  }

  let zapStatus: ZapUpiOrderStatusResult;
  try {
    zapStatus = await fetchZapUpiOrderStatus(orderId, {
      timeoutMs: options.timeoutMs,
    });
  } catch (err: unknown) {
    const e = err as Error & { retryable?: boolean };
    await admin
      .from("payment_transactions")
      .update({
        reconcile_attempts: Number(tx.reconcile_attempts || 0) + 1,
        last_reconciled_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", tx.id);

    return {
      ok: false,
      status: currentStatus,
      saleId: null,
      alreadyFulfilled: false,
      code: "UPSTREAM_UNAVAILABLE",
      error: e.message || "Could not verify order status with ZapUPI",
      retryable: Boolean(e.retryable ?? true),
    };
  }

  // Validate returned order_id if present
  if (zapStatus.orderId && zapStatus.orderId !== orderId) {
    await admin.rpc("mark_zapupi_transaction_state", {
      p_order_id: orderId,
      p_target_status: "failed",
      p_reason: `Provider order_id mismatch: ${zapStatus.orderId}`,
      p_provider_txn_id: zapStatus.txnId,
      p_provider_environment: zapStatus.environment,
      p_raw_response: zapStatus.raw,
    });
    return {
      ok: false,
      status: "failed",
      saleId: null,
      alreadyFulfilled: false,
      code: "ORDER_ID_MISMATCH",
      error: "Provider order ID mismatch",
    };
  }

  // Reject test/sandbox environment or DUMMY test txn_id responses in production
  if (
    !isZapUpiEnvironmentAllowed(zapStatus.environment) ||
    isZapUpiTestTxnId(zapStatus.txnId)
  ) {
    await admin.rpc("mark_zapupi_transaction_state", {
      p_order_id: orderId,
      p_target_status: "failed",
      p_reason: isZapUpiTestTxnId(zapStatus.txnId)
        ? "Disallowed test transaction ID (DUMMY)"
        : `Disallowed provider environment: ${zapStatus.environment}`,
      p_provider_txn_id: zapStatus.txnId,
      p_provider_environment: zapStatus.environment,
      p_raw_response: zapStatus.raw,
    });
    return {
      ok: false,
      status: "failed",
      saleId: null,
      alreadyFulfilled: false,
      code: "DISALLOWED_ENVIRONMENT",
      error: "Payment could not be verified",
    };
  }

  // Validate currency if returned
  if (zapStatus.currency && zapStatus.currency !== "INR") {
    await admin.rpc("mark_zapupi_transaction_state", {
      p_order_id: orderId,
      p_target_status: "failed",
      p_reason: `Currency mismatch: ${zapStatus.currency}`,
      p_provider_txn_id: zapStatus.txnId,
      p_provider_environment: zapStatus.environment,
      p_raw_response: zapStatus.raw,
    });
    return {
      ok: false,
      status: "failed",
      saleId: null,
      alreadyFulfilled: false,
      code: "CURRENCY_MISMATCH",
      error: "Unsupported currency returned by provider",
    };
  }

  if (zapStatus.normalizedStatus === "paid") {
    const verifiedPaidAmount = zapStatus.payAmount ?? zapStatus.amount;

    // If ZapUPI returns both amount and pay_amount, both must agree with expected_amount
    if (
      zapStatus.amount !== null &&
      zapStatus.payAmount !== null &&
      Math.abs(zapStatus.amount - zapStatus.payAmount) > 0.01
    ) {
      await admin.rpc("mark_zapupi_transaction_state", {
        p_order_id: orderId,
        p_target_status: "failed",
        p_reason: `Inconsistent provider amounts: amount=${zapStatus.amount}, pay_amount=${zapStatus.payAmount}`,
        p_provider_txn_id: zapStatus.txnId,
        p_provider_environment: zapStatus.environment,
        p_raw_response: zapStatus.raw,
      });
      return {
        ok: false,
        status: "failed",
        saleId: null,
        alreadyFulfilled: false,
        code: "AMOUNT_MISMATCH",
        error: "Paid amount mismatch",
      };
    }

    const { data: fulfillResult, error: fulfillError } = await admin.rpc(
      "fulfill_zapupi_transaction",
      {
        p_order_id: orderId,
        p_provider_txn_id: zapStatus.txnId,
        p_utr: zapStatus.utr,
        p_paid_amount: verifiedPaidAmount,
        p_provider_environment: zapStatus.environment,
        p_raw_status_response: zapStatus.raw,
      }
    );

    if (fulfillError) {
      return {
        ok: false,
        status: currentStatus,
        saleId: null,
        alreadyFulfilled: false,
        code: "FULFILLMENT_ERROR",
        error: fulfillError.message || "Failed to fulfill transaction",
        retryable: true,
      };
    }

    const resObj = (fulfillResult ?? {}) as {
      ok?: boolean;
      code?: string;
      message?: string;
      sale_id?: string | null;
      already_fulfilled?: boolean;
      status?: PaymentState;
    };

    if (!resObj.ok) {
      return {
        ok: false,
        status: resObj.status ?? "failed",
        saleId: null,
        alreadyFulfilled: false,
        code: resObj.code,
        error: resObj.message || "Payment verification failed",
      };
    }

    if (!resObj.already_fulfilled && tx.transaction_type === "product_purchase" && tx.product_id) {
      const { data: productMeta } = await admin
        .from("products")
        .select("title, category")
        .eq("id", tx.product_id)
        .maybeSingle();

      await sendServerPurchaseToGa4({
        orderId,
        gaClientId: tx.ga_client_id,
        productId: tx.product_id,
        productTitle: productMeta?.title ?? "Digital Product",
        category: productMeta?.category ?? null,
        value: Number(verifiedPaidAmount ?? tx.expected_amount ?? 0),
        couponCode: tx.coupon_code ?? null,
      });
    }

    return {
      ok: true,
      status: "paid",
      saleId: resObj.sale_id ?? null,
      alreadyFulfilled: Boolean(resObj.already_fulfilled),
    };
  }

  if (zapStatus.normalizedStatus === "failed") {
    await admin.rpc("mark_zapupi_transaction_state", {
      p_order_id: orderId,
      p_target_status: "failed",
      p_reason: `Gateway reported status: ${zapStatus.rawStatus}`,
      p_provider_txn_id: zapStatus.txnId,
      p_provider_environment: zapStatus.environment,
      p_raw_response: zapStatus.raw,
    });

    return {
      ok: false,
      status: "failed",
      saleId: null,
      alreadyFulfilled: false,
      code: "PAYMENT_FAILED",
      error: "Payment failed or was cancelled",
    };
  }

  if (zapStatus.isOrderNotFound && currentStatus === "processing") {
    await admin.rpc("mark_zapupi_transaction_state", {
      p_order_id: orderId,
      p_target_status: "failed",
      p_reason: zapStatus.errorMessage || "Order was not registered by payment gateway",
      p_provider_txn_id: null,
      p_provider_environment: zapStatus.environment,
      p_raw_response: zapStatus.raw,
    });

    return {
      ok: false,
      status: "failed",
      saleId: null,
      alreadyFulfilled: false,
      code: "GATEWAY_ORDER_NOT_FOUND",
      error: "Payment could not be completed. Please start a new order.",
    };
  }

  // Still pending upstream; check local expiration window
  if (tx.expires_at && new Date(tx.expires_at).getTime() < Date.now()) {
    await admin.rpc("mark_zapupi_transaction_state", {
      p_order_id: orderId,
      p_target_status: "expired",
      p_reason: "Order expired while awaiting payment",
      p_provider_txn_id: zapStatus.txnId,
      p_provider_environment: zapStatus.environment,
      p_raw_response: zapStatus.raw,
    });

    return {
      ok: false,
      status: "expired",
      saleId: null,
      alreadyFulfilled: false,
      code: "ORDER_EXPIRED",
      error: "Payment order expired",
    };
  }

  await admin
    .from("payment_transactions")
    .update({
      reconcile_attempts: Number(tx.reconcile_attempts || 0) + 1,
      last_reconciled_at: new Date().toISOString(),
      raw_status_response: zapStatus.raw,
      updated_at: new Date().toISOString(),
    })
    .eq("id", tx.id);

  return {
    ok: true,
    status: currentStatus,
    saleId: null,
    alreadyFulfilled: false,
  };
}

/**
 * Initiates a server-verified wallet deposit order via the same centralized ZapUPI pipeline.
 */
export async function createZapUpiWalletDepositOrder(
  admin: SupabaseClient,
  params: {
    sellerId: string;
    amount: number;
    idempotencyKey: string;
    redirectUrl: string;
    webhookUrlOverride?: string;
    customerMobile?: string;
  }
) {
  const cleanAmount = Math.round(Number(params.amount) * 100) / 100;
  if (!Number.isFinite(cleanAmount) || cleanAmount < 1 || cleanAmount > 100000) {
    throw Object.assign(new Error("Invalid wallet deposit amount"), { status: 400 });
  }

  const { data: wallet } = await admin
    .from("wallets")
    .select("id, seller_id")
    .eq("seller_id", params.sellerId)
    .maybeSingle();

  if (!wallet) {
    throw Object.assign(new Error("Seller wallet not found"), { status: 404 });
  }

  const orderId = generateUniqueOrderId();
  const { error: insertError } = await admin
    .from("payment_transactions")
    .insert({
      order_id: orderId,
      idempotency_key: params.idempotencyKey,
      transaction_type: "wallet_deposit",
      provider: "zapupi",
      product_id: null,
      seller_id: params.sellerId,
      buyer_user_id: params.sellerId,
      base_amount: cleanAmount,
      discount_amount: 0,
      expected_amount: cleanAmount,
      currency: "INR",
      status: "pending",
    });

  if (insertError) {
    throw new Error(insertError.message || "Failed to initialize wallet deposit");
  }

  const zapOrder = await createZapUpiOrder({
    orderId,
    amount: cleanAmount,
    remark: `Wallet Deposit ${params.sellerId.slice(0, 8)}`,
    customerMobile: params.customerMobile,
    redirectUrl: params.redirectUrl,
    webhookUrlOverride: params.webhookUrlOverride,
  });

  await admin
    .from("payment_transactions")
    .update({
      payment_url: zapOrder.paymentUrl,
      provider_pay_id: zapOrder.payId,
      raw_create_response: zapOrder.raw,
      updated_at: new Date().toISOString(),
    })
    .eq("order_id", orderId);

  return { orderId, ...zapOrder, amount: cleanAmount };
}
