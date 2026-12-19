import type { SupabaseClient } from "@supabase/supabase-js";
import type { OrderEntity, PaymentEntity } from "cashfree-pg";
import { sendServerPurchaseToGa4 } from "@/lib/analyticsServer";
import { createCashfreeClient } from "./client";
import type { CashfreeVerifiedOrderState, PaymentState } from "./types";

if (typeof window !== "undefined") {
  throw new Error("Cashfree verification service must only run on the server");
}

function selectSuccessfulPayment(payments: PaymentEntity[]): PaymentEntity | null {
  return (
    payments.find(
      (p) =>
        String(p.payment_status || "").toUpperCase() === "SUCCESS" &&
        p.is_captured !== false
    ) ?? null
  );
}

function selectLatestAttempt(payments: PaymentEntity[]): PaymentEntity | null {
  if (!payments.length) return null;
  const sorted = [...payments].sort((a, b) => {
    const tA = new Date(a.payment_completion_time || a.payment_time || 0).getTime();
    const tB = new Date(b.payment_completion_time || b.payment_time || 0).getTime();
    return tB - tA;
  });
  return sorted[0] ?? null;
}

/**
 * Fetches both Cashfree Order and Payment Attempts concurrently from Cashfree's server API.
 */
export async function fetchCashfreeOrderAndPayments(
  orderId: string,
  options: { timeoutMs?: number } = {}
): Promise<{
  order: OrderEntity;
  payments: PaymentEntity[];
  mode: "sandbox" | "production";
}> {
  const { cashfree, config } = createCashfreeClient();
  const timeout = options.timeoutMs ?? 6000;

  try {
    const [orderRes, paymentsRes] = await Promise.all([
      cashfree.PGFetchOrder(orderId, undefined, undefined, { timeout }),
      cashfree.PGOrderFetchPayments(orderId, undefined, undefined, { timeout }),
    ]);

    return {
      order: orderRes.data,
      payments: Array.isArray(paymentsRes.data) ? paymentsRes.data : [],
      mode: config.mode,
    };
  } catch (err: unknown) {
    const e = err as {
      code?: string;
      message?: string;
      response?: { status?: number; data?: { message?: string } };
    };
    const httpStatus = e.response?.status ?? 0;
    const msg =
      e.response?.data?.message ||
      e.message ||
      "Could not verify order with Cashfree";
    throw Object.assign(new Error(msg), {
      status: httpStatus || 504,
      retryable: httpStatus === 0 || httpStatus === 429 || httpStatus >= 500,
    });
  }
}

/**
 * Authoritatively verifies a Cashfree order via Cashfree PG Fetch Order + Fetch Payments
 * APIs and runs atomic database fulfillment (`fulfill_payment_transaction`).
 */
export async function verifyAndReconcileCashfreeOrder(
  admin: SupabaseClient,
  orderId: string,
  options: { timeoutMs?: number } = {}
): Promise<CashfreeVerifiedOrderState> {
  const { data: tx, error: txError } = await admin
    .from("payment_transactions")
    .select(
      "id, order_id, provider, transaction_type, product_id, coupon_code, ga_client_id, status, sale_id, cf_order_id, expected_amount, currency, provider_txn_id, provider_utr, expires_at, reconcile_attempts"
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
      cfOrderId: tx.cf_order_id ?? null,
      cfPaymentId: tx.provider_txn_id ?? null,
      utr: tx.provider_utr ?? null,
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
      cfOrderId: tx.cf_order_id ?? null,
      cfPaymentId: tx.provider_txn_id ?? null,
      alreadyFulfilled: false,
      code: "TERMINAL_STATE",
      error: `Transaction is ${currentStatus}`,
    };
  }

  if (tx.provider !== "cashfree") {
    return {
      ok: false,
      status: currentStatus,
      saleId: tx.sale_id,
      alreadyFulfilled: false,
      code: "LEGACY_PROVIDER",
      error: "Legacy transaction cannot be verified via Cashfree",
    };
  }

  let remote: {
    order: OrderEntity;
    payments: PaymentEntity[];
    mode: "sandbox" | "production";
  };
  try {
    remote = await fetchCashfreeOrderAndPayments(orderId, {
      timeoutMs: options.timeoutMs,
    });
  } catch (err: unknown) {
    const e = err as Error & { status?: number; retryable?: boolean };
    await admin
      .from("payment_transactions")
      .update({
        reconcile_attempts: Number(tx.reconcile_attempts || 0) + 1,
        last_reconciled_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", tx.id);

    // If Cashfree returned 404 for an order stuck in `processing` (timed-out create),
    // mark failed so the buyer can retry cleanly.
    if (e.status === 404 && currentStatus === "processing") {
      await admin.rpc("mark_payment_transaction_state", {
        p_order_id: orderId,
        p_target_status: "failed",
        p_reason: "Order not registered at Cashfree after timeout",
        p_cf_order_id: tx.cf_order_id ?? null,
        p_provider_txn_id: null,
        p_provider_environment: null,
        p_raw_response: { error: e.message },
      });
      return {
        ok: false,
        status: "failed",
        saleId: null,
        alreadyFulfilled: false,
        code: "ORDER_NOT_CREATED",
        error: "Payment session could not be verified. Please try again.",
        retryable: false,
      };
    }

    return {
      ok: false,
      status: currentStatus,
      saleId: null,
      alreadyFulfilled: false,
      code: "UPSTREAM_UNAVAILABLE",
      error: e.message || "Could not verify payment status right now.",
      retryable: Boolean(e.retryable ?? true),
    };
  }

  const { order, payments, mode } = remote;
  const rawPayload: Record<string, unknown> = {
    order,
    payments,
    mode,
  };

  if (order.order_id && order.order_id !== orderId) {
    await admin.rpc("mark_payment_transaction_state", {
      p_order_id: orderId,
      p_target_status: "failed",
      p_reason: `Cashfree order_id mismatch: ${order.order_id}`,
      p_cf_order_id: order.cf_order_id ? String(order.cf_order_id) : null,
      p_provider_txn_id: null,
      p_provider_environment: mode,
      p_raw_response: rawPayload,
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

  const remoteCfOrderId = order.cf_order_id ? String(order.cf_order_id) : null;
  if (tx.cf_order_id && remoteCfOrderId && tx.cf_order_id !== remoteCfOrderId) {
    await admin.rpc("mark_payment_transaction_state", {
      p_order_id: orderId,
      p_target_status: "failed",
      p_reason: `Cashfree cf_order_id mismatch: expected ${tx.cf_order_id}, got ${remoteCfOrderId}`,
      p_cf_order_id: remoteCfOrderId,
      p_provider_txn_id: null,
      p_provider_environment: mode,
      p_raw_response: rawPayload,
    });
    return {
      ok: false,
      status: "failed",
      saleId: null,
      alreadyFulfilled: false,
      code: "PROVIDER_ORDER_MISMATCH",
      error: "Payment verification mismatch",
    };
  }

  const orderStatus = String(order.order_status || "").toUpperCase();
  const orderCurrency = String(order.order_currency || "").toUpperCase();

  if (orderCurrency && orderCurrency !== "INR") {
    await admin.rpc("mark_payment_transaction_state", {
      p_order_id: orderId,
      p_target_status: "failed",
      p_reason: `Currency mismatch: ${orderCurrency}`,
      p_cf_order_id: remoteCfOrderId,
      p_provider_txn_id: null,
      p_provider_environment: mode,
      p_raw_response: rawPayload,
    });
    return {
      ok: false,
      status: "failed",
      saleId: null,
      alreadyFulfilled: false,
      code: "CURRENCY_MISMATCH",
      error: "Unsupported currency returned by gateway",
    };
  }

  const successfulPayment = selectSuccessfulPayment(payments);

  if (orderStatus === "PAID" && successfulPayment) {
    const cfPaymentId = successfulPayment.cf_payment_id
      ? String(successfulPayment.cf_payment_id)
      : null;
    const payCurrency = String(
      successfulPayment.payment_currency || order.order_currency || ""
    ).toUpperCase();

    if (payCurrency && payCurrency !== "INR") {
      await admin.rpc("mark_payment_transaction_state", {
        p_order_id: orderId,
        p_target_status: "failed",
        p_reason: `Payment currency mismatch: ${payCurrency}`,
        p_cf_order_id: remoteCfOrderId,
        p_provider_txn_id: cfPaymentId,
        p_provider_environment: mode,
        p_raw_response: rawPayload,
      });
      return {
        ok: false,
        status: "failed",
        saleId: null,
        alreadyFulfilled: false,
        code: "CURRENCY_MISMATCH",
        error: "Unsupported payment currency",
      };
    }

    const paidAmount = Number(
      successfulPayment.order_amount ??
        successfulPayment.payment_amount ??
        order.order_amount ??
        NaN
    );

    if (
      !Number.isFinite(paidAmount) ||
      Math.abs(paidAmount - Number(tx.expected_amount)) > 0.01
    ) {
      await admin.rpc("mark_payment_transaction_state", {
        p_order_id: orderId,
        p_target_status: "failed",
        p_reason: `Amount mismatch: expected ${tx.expected_amount}, got ${paidAmount}`,
        p_cf_order_id: remoteCfOrderId,
        p_provider_txn_id: cfPaymentId,
        p_provider_environment: mode,
        p_raw_response: rawPayload,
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

    const utr = successfulPayment.bank_reference
      ? String(successfulPayment.bank_reference)
      : null;

    const { data: fulfillResult, error: fulfillError } = await admin.rpc(
      "fulfill_payment_transaction",
      {
        p_order_id: orderId,
        p_cf_order_id: remoteCfOrderId,
        p_provider_txn_id: cfPaymentId,
        p_utr: utr,
        p_paid_amount: paidAmount,
        p_provider_environment: mode,
        p_raw_status_response: rawPayload,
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

    if (
      !resObj.already_fulfilled &&
      tx.transaction_type === "product_purchase" &&
      tx.product_id
    ) {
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
        value: paidAmount,
        couponCode: tx.coupon_code ?? null,
      });
    }

    return {
      ok: true,
      status: "paid",
      saleId: resObj.sale_id ?? null,
      cfOrderId: remoteCfOrderId,
      cfPaymentId,
      utr,
      alreadyFulfilled: Boolean(resObj.already_fulfilled),
    };
  }

  if (orderStatus === "EXPIRED") {
    await admin.rpc("mark_payment_transaction_state", {
      p_order_id: orderId,
      p_target_status: "expired",
      p_reason: "Cashfree order expired without payment",
      p_cf_order_id: remoteCfOrderId,
      p_provider_txn_id: null,
      p_provider_environment: mode,
      p_raw_response: rawPayload,
    });
    return {
      ok: false,
      status: "expired",
      saleId: null,
      alreadyFulfilled: false,
      code: "ORDER_EXPIRED",
      error: "Payment session expired",
    };
  }

  if (orderStatus === "TERMINATED") {
    await admin.rpc("mark_payment_transaction_state", {
      p_order_id: orderId,
      p_target_status: "failed",
      p_reason: "Cashfree order was terminated",
      p_cf_order_id: remoteCfOrderId,
      p_provider_txn_id: null,
      p_provider_environment: mode,
      p_raw_response: rawPayload,
    });
    return {
      ok: false,
      status: "failed",
      saleId: null,
      alreadyFulfilled: false,
      code: "ORDER_TERMINATED",
      error: "Payment was cancelled",
    };
  }

  // Order is still ACTIVE: inspect latest attempt without locking out retries
  const latestAttempt = selectLatestAttempt(payments);
  const latestStatus = String(latestAttempt?.payment_status || "").toUpperCase();
  const attemptFailed =
    latestStatus === "FAILED" ||
    latestStatus === "CANCELLED" ||
    latestStatus === "USER_DROPPED" ||
    latestStatus === "VOID";

  if (tx.expires_at && new Date(tx.expires_at).getTime() < Date.now()) {
    await admin.rpc("mark_payment_transaction_state", {
      p_order_id: orderId,
      p_target_status: "expired",
      p_reason: "Order expired while awaiting payment",
      p_cf_order_id: remoteCfOrderId,
      p_provider_txn_id: latestAttempt?.cf_payment_id
        ? String(latestAttempt.cf_payment_id)
        : null,
      p_provider_environment: mode,
      p_raw_response: rawPayload,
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
      raw_status_response: rawPayload,
      updated_at: new Date().toISOString(),
    })
    .eq("id", tx.id);

  return {
    ok: true,
    status: currentStatus,
    saleId: null,
    cfOrderId: remoteCfOrderId,
    alreadyFulfilled: false,
    attemptFailed,
    ...(attemptFailed
      ? {
          code: `ATTEMPT_${latestStatus}`,
          error:
            latestAttempt?.payment_message ||
            latestAttempt?.error_details?.error_description ||
            "Payment attempt was not completed.",
        }
      : {}),
  };
}
