import { createHash, randomBytes, timingSafeEqual } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createCashfreeClient } from "./client";
import type {
  AppliedCouponInfo,
  CashfreeCreateOrderResult,
  ComputedCheckoutPricing,
} from "./types";

if (typeof window !== "undefined") {
  throw new Error("Cashfree order service must only run on the server");
}

export const ORDER_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
export const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_-]{8,128}$/;
export const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;

export function generateUniqueOrderId(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = randomBytes(10).toString("hex").toUpperCase();
  return `MM${ts}${rand}`;
}

export function generateCheckoutToken(): {
  rawToken: string;
  tokenHash: string;
} {
  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  return { rawToken, tokenHash };
}

export function verifyCheckoutTokenHash(
  rawToken: string | undefined,
  expectedHash: string | null | undefined
): boolean {
  if (!rawToken || !expectedHash) return false;
  const actualHash = createHash("sha256").update(rawToken).digest("hex");
  const a = Buffer.from(actualHash, "hex");
  const b = Buffer.from(expectedHash, "hex");
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

/**
 * Authoritative server-side bill computation from Supabase records.
 * Never trusts price, seller_id, or discount values supplied by the browser.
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

  const rawDiscount = Number(product.discount ?? 0);
  const productDiscountPct =
    Number.isFinite(rawDiscount) && rawDiscount > 0 && rawDiscount <= 100
      ? rawDiscount
      : 0;

  const priceAfterProductDiscount = Math.max(
    0,
    basePrice - (basePrice * productDiscountPct) / 100
  );

  let finalAmount = priceAfterProductDiscount;
  let couponApplied: AppliedCouponInfo | null = null;

  if (couponCode && couponCode.trim()) {
    const cleanCode = couponCode.trim();
    const { data: couponRows, error: couponError } = await admin.rpc(
      "validate_coupon",
      {
        p_code: cleanCode,
        p_seller_id: product.seller_id,
        p_amount: priceAfterProductDiscount,
      }
    );

    const couponRow = Array.isArray(couponRows) ? couponRows[0] : couponRows;

    if (couponError || !couponRow || !couponRow.is_valid) {
      throw Object.assign(
        new Error(
          couponRow?.error_message || "Invalid or inapplicable coupon code"
        ),
        { status: 400 }
      );
    }

    const couponPct = Number(couponRow.discount_percentage);
    if (Number.isFinite(couponPct) && couponPct > 0) {
      finalAmount = Math.max(
        0,
        priceAfterProductDiscount -
          (priceAfterProductDiscount * couponPct) / 100
      );
      couponApplied = {
        code: cleanCode.toUpperCase(),
        discountPercent: couponPct,
        label: `${couponPct}% OFF`,
      };
    }
  }

  finalAmount = Math.round(finalAmount * 100) / 100;

  if (!Number.isFinite(finalAmount) || finalAmount <= 0) {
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

function extractAxiosErrorInfo(err: unknown): {
  status: number;
  message: string;
  raw: Record<string, unknown>;
  isUncertainOutcome: boolean;
} {
  const e = err as {
    code?: string;
    message?: string;
    response?: { status?: number; data?: Record<string, unknown> };
  };

  const httpStatus = e.response?.status ?? 0;
  const data =
    e.response?.data && typeof e.response.data === "object"
      ? e.response.data
      : {};
  const msg =
    typeof data.message === "string" && data.message.trim()
      ? data.message.trim()
      : e.message || "Cashfree order creation failed";

  const isNetworkOrTimeout =
    httpStatus === 0 ||
    httpStatus >= 500 ||
    e.code === "ECONNABORTED" ||
    e.code === "ETIMEDOUT";

  return {
    status: httpStatus || 502,
    message: msg,
    raw: Object.keys(data).length > 0 ? data : { message: msg },
    isUncertainOutcome: isNetworkOrTimeout,
  };
}

export async function createCashfreeOrder(params: {
  orderId: string;
  amount: number;
  customerId: string;
  customerPhone: string;
  customerEmail?: string | null;
  customerName?: string | null;
  returnUrl: string;
  notifyUrl: string;
  orderNote: string;
  orderTags?: Record<string, string>;
  idempotencyKey?: string;
  timeoutMs?: number;
}): Promise<CashfreeCreateOrderResult> {
  const { cashfree } = createCashfreeClient();

  try {
    const response = await cashfree.PGCreateOrder(
      {
        order_id: params.orderId,
        order_amount: Math.round(params.amount * 100) / 100,
        order_currency: "INR",
        customer_details: {
          customer_id: params.customerId,
          customer_phone: params.customerPhone,
          ...(params.customerEmail
            ? { customer_email: params.customerEmail }
            : {}),
          ...(params.customerName
            ? { customer_name: params.customerName }
            : {}),
        },
        order_meta: {
          return_url: params.returnUrl,
          notify_url: params.notifyUrl,
        },
        order_note: params.orderNote.slice(0, 200),
        ...(params.orderTags ? { order_tags: params.orderTags } : {}),
      },
      undefined,
      params.idempotencyKey,
      { timeout: params.timeoutMs ?? 8000 }
    );

    const entity = response.data;
    const raw = (entity ?? {}) as unknown as Record<string, unknown>;
    const paymentSessionId = entity?.payment_session_id?.trim();

    if (!paymentSessionId) {
      throw Object.assign(
        new Error("Cashfree did not return a payment_session_id"),
        { status: 502, raw, isUncertainOutcome: true }
      );
    }

    return {
      cfOrderId: entity.cf_order_id ? String(entity.cf_order_id) : null,
      orderId: entity.order_id || params.orderId,
      paymentSessionId,
      orderStatus: entity.order_status || "ACTIVE",
      orderExpiryTime: entity.order_expiry_time || null,
      raw,
    };
  } catch (err: unknown) {
    if (
      err instanceof Error &&
      "isUncertainOutcome" in err &&
      typeof (err as { isUncertainOutcome?: unknown }).isUncertainOutcome ===
        "boolean"
    ) {
      throw err;
    }
    const info = extractAxiosErrorInfo(err);
    throw Object.assign(new Error(info.message), {
      status: info.status,
      raw: info.raw,
      isUncertainOutcome: info.isUncertainOutcome,
    });
  }
}

/**
 * Initiates a server-verified wallet deposit order via Cashfree.
 */
export async function createCashfreeWalletDepositOrder(
  admin: SupabaseClient,
  params: {
    sellerId: string;
    customerPhone: string;
    customerEmail?: string | null;
    amount: number;
    idempotencyKey: string;
    returnUrl: string;
    notifyUrl: string;
  }
) {
  const cleanAmount = Math.round(Number(params.amount) * 100) / 100;
  if (!Number.isFinite(cleanAmount) || cleanAmount < 1 || cleanAmount > 100000) {
    throw Object.assign(new Error("Invalid wallet deposit amount"), {
      status: 400,
    });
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
      provider: "cashfree",
      product_id: null,
      seller_id: params.sellerId,
      buyer_user_id: params.sellerId,
      customer_phone: params.customerPhone,
      base_amount: cleanAmount,
      discount_amount: 0,
      expected_amount: cleanAmount,
      currency: "INR",
      status: "pending",
    });

  if (insertError) {
    throw Object.assign(
      new Error("Could not initialize wallet deposit order"),
      { status: 500 }
    );
  }

  const cfOrder = await createCashfreeOrder({
    orderId,
    amount: cleanAmount,
    customerId: params.sellerId,
    customerPhone: params.customerPhone,
    customerEmail: params.customerEmail,
    returnUrl: params.returnUrl,
    notifyUrl: params.notifyUrl,
    orderNote: `Metricmart Wallet Top-up`,
    orderTags: { transaction_type: "wallet_deposit" },
    idempotencyKey: params.idempotencyKey,
  });

  await admin
    .from("payment_transactions")
    .update({
      cf_order_id: cfOrder.cfOrderId,
      payment_session_id: cfOrder.paymentSessionId,
      raw_create_response: cfOrder.raw,
      updated_at: new Date().toISOString(),
    })
    .eq("order_id", orderId);

  return cfOrder;
}
