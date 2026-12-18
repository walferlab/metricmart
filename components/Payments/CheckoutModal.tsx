"use client";

import Link from "next/link";
import {
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Copy01Icon,
  Download01Icon,
  PartyIcon,
  RupeeShieldIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState, useEffect, useCallback, useRef } from "react";
import { safeParseJsonResponse } from "@/lib/payments/http";
import {
  getGaClientIdFromCookie,
  trackAddPaymentInfo,
  trackButtonClick,
  trackPurchaseOnce,
} from "@/lib/analytics";

export interface VerifiedPurchaseReceipt {
  orderId: string;
  saleId: string;
  productTitle?: string | null;
  amountPaid?: number;
  paidAt?: string | null;
  utr?: string | null;
}

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Called when buyer clicks Download or closes after server-verified ZapUPI payment. */
  onPaymentSuccess: (saleId: string, orderId?: string) => void;
  productId: string;
  productTitle: string;
  price: string | number;
  discount?: string | number | null;
  /** Set when returning from ZapUPI hosted payment redirect (?zap_order=...). */
  initialOrderId?: string | null;
}

interface QuoteDetails {
  amount: number;
  currency: string;
  basePrice: number;
  productDiscount: number | null;
  priceAfterProductDiscount: number;
  coupon: { code: string; discountPercent: number; label: string } | null;
}

interface ZapUpiOrderResponse extends QuoteDetails {
  orderId: string;
  status?: string;
  saleId?: string;
  paymentUrl: string | null;
  payId: string | null;
  upiButton: string | null;
  paymentImageUrl: string | null;
}

type ModalStep =
  | "bill"
  | "creating"
  | "awaiting_upi"
  | "verifying"
  | "paid"
  | "error";

const fmt = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(n);

function createClientIdempotencyKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID().replace(/-/g, "");
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
}

export default function CheckoutModal(props: CheckoutModalProps) {
  if (!props.isOpen) return null;
  return (
    <CheckoutModalInner
      key={`${props.productId}-${props.initialOrderId ?? "new"}`}
      {...props}
    />
  );
}

function CheckoutModalInner({
  onClose,
  onPaymentSuccess,
  productId,
  productTitle,
  price,
  discount,
  initialOrderId = null,
}: CheckoutModalProps) {
  const [step, setStep] = useState<ModalStep>(
    initialOrderId ? "verifying" : "bill"
  );
  const [couponInput, setCouponInput] = useState("");
  const [couponError, setCouponError] = useState("");
  const [couponLoading, setCouponLoading] = useState(false);
  const [quote, setQuote] = useState<QuoteDetails | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    createClientIdempotencyKey()
  );
  const [activeOrder, setActiveOrder] = useState<ZapUpiOrderResponse | null>(
    null
  );
  const [verifyingOrderId, setVerifyingOrderId] = useState<string | null>(
    initialOrderId
  );
  const [receipt, setReceipt] = useState<VerifiedPurchaseReceipt | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const overlayRef = useRef<HTMLDivElement>(null);
  const isSubmittingRef = useRef(false);

  const numPrice = parseFloat(String(price).replace(/[^0-9.]/g, ""));
  const numDiscount = parseFloat(
    String(discount || "0").replace(/[^0-9.]/g, "")
  );
  const hasProductDiscount = !isNaN(numDiscount) && numDiscount > 0;
  const isPercentage =
    String(discount || "").includes("%") ||
    (numDiscount > 0 && numDiscount <= 100);
  const localDiscounted = hasProductDiscount
    ? Math.max(
        0,
        isPercentage
          ? numPrice - (numPrice * numDiscount) / 100
          : numPrice - numDiscount
      )
    : numPrice;

  const isBusy = step === "creating" || step === "verifying";

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isBusy) onClose();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [isBusy, onClose]);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  const verifyOrderStatus = useCallback(
    async (
      orderId: string
    ): Promise<"paid" | "failed" | "expired" | "pending" | "processing"> => {
      const res = await fetch("/api/payments/zapupi/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      const parsed = await safeParseJsonResponse<{
        orderId?: string;
        status?: string;
        saleId?: string;
        productTitle?: string | null;
        amountPaid?: number;
        paidAt?: string | null;
        utr?: string | null;
        error?: string;
      }>(res);
      const data = parsed.data ?? {};

      if (!res.ok || parsed.isNonJson) {
        throw new Error(
          data.error ?? "Unable to verify payment right now. Please try again."
        );
      }

      if (data.status === "paid" && data.saleId) {
        const verifiedOrderId = data.orderId ?? orderId;
        const paidVal = Number(data.amountPaid ?? 0);
        setReceipt({
          orderId: verifiedOrderId,
          saleId: data.saleId,
          productTitle: data.productTitle ?? productTitle,
          amountPaid: data.amountPaid,
          paidAt: data.paidAt,
          utr: data.utr,
        });
        trackPurchaseOnce({
          transactionId: verifiedOrderId,
          value: paidVal,
          coupon: quote?.coupon?.code ?? null,
          item: {
            item_id: productId,
            item_name: data.productTitle ?? productTitle,
            price: paidVal,
            quantity: 1,
          },
        });
        setStep("paid");
        return "paid";
      }

      if (
        data.status === "failed" ||
        data.status === "expired" ||
        data.status === "refunded"
      ) {
        throw new Error(data.error ?? `Payment ${data.status}`);
      }

      return data.status === "processing" ? "processing" : "pending";
    },
    [productTitle, productId, quote]
  );

  useEffect(() => {
    if (!verifyingOrderId) return;
    if (step !== "verifying" && step !== "awaiting_upi") return;

    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 20;

    const runCheck = async () => {
      try {
        const result = await verifyOrderStatus(verifyingOrderId);
        if (cancelled) return;
        if (result === "pending" || result === "processing") {
          attempts += 1;
          if (attempts === 1 && step === "verifying") {
            setStep("awaiting_upi");
          }
          if (attempts < maxAttempts) {
            timer = window.setTimeout(runCheck, 3000);
          }
        }
      } catch (err: unknown) {
        if (cancelled) return;
        setErrorMsg(
          err instanceof Error ? err.message : "Payment verification failed"
        );
        setStep("error");
      }
    };

    let timer = window.setTimeout(runCheck, step === "verifying" ? 0 : 3000);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [verifyingOrderId, step, verifyOrderStatus]);

  const applyCoupon = useCallback(async () => {
    if (!couponInput.trim() || couponLoading || isBusy) return;
    setCouponError("");
    setCouponLoading(true);
    try {
      const res = await fetch("/api/payments/zapupi/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          couponCode: couponInput.trim(),
        }),
      });
      const parsed = await safeParseJsonResponse<QuoteDetails & { error?: string }>(
        res
      );
      if (!res.ok || parsed.isNonJson || !parsed.data) {
        setCouponError(parsed.data?.error ?? "Invalid coupon");
        return;
      }
      trackButtonClick({
        label: "apply_coupon",
        location: "checkout_modal",
        itemId: productId,
      });
      setQuote(parsed.data as QuoteDetails);
      setIdempotencyKey(createClientIdempotencyKey());
    } catch {
      setCouponError("Network error. Please try again.");
    } finally {
      setCouponLoading(false);
    }
  }, [productId, couponInput, couponLoading, isBusy]);

  const removeCoupon = useCallback(() => {
    if (isBusy) return;
    setCouponInput("");
    setCouponError("");
    setQuote(null);
    setIdempotencyKey(createClientIdempotencyKey());
  }, [isBusy]);

  const handlePayNow = useCallback(async () => {
    if (isSubmittingRef.current || isBusy) return;
    isSubmittingRef.current = true;
    setStep("creating");
    setErrorMsg("");

    try {
      const checkoutValue = Number(quote?.amount ?? localDiscounted ?? numPrice) || 0;
      trackAddPaymentInfo({
        paymentType: "ZapUPI",
        value: checkoutValue,
        coupon: quote?.coupon?.code ?? null,
        item: {
          item_id: productId,
          item_name: productTitle,
          price: checkoutValue,
          quantity: 1,
        },
      });

      if (activeOrder && activeOrder.paymentUrl) {
        window.location.assign(activeOrder.paymentUrl);
        return;
      }

      const gaClientId = getGaClientIdFromCookie();
      const res = await fetch("/api/payments/zapupi/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          couponCode: quote?.coupon?.code ?? null,
          idempotencyKey,
          ...(gaClientId ? { gaClientId } : {}),
        }),
      });
      const parsed = await safeParseJsonResponse<
        ZapUpiOrderResponse & {
          error?: string;
          needsReconcile?: boolean;
        }
      >(res);
      const data = parsed.data;

      if (!res.ok || parsed.isNonJson || !data) {
        if (data?.needsReconcile && data.orderId) {
          setVerifyingOrderId(data.orderId);
          setStep("verifying");
          return;
        }
        throw new Error(
          data?.error ?? "Unable to start payment right now. Please try again."
        );
      }

      if (data.status === "paid" && data.saleId) {
        setReceipt({
          orderId: data.orderId,
          saleId: data.saleId,
          productTitle,
          amountPaid: data.amount,
        });
        trackPurchaseOnce({
          transactionId: data.orderId,
          value: Number(data.amount ?? 0),
          coupon: quote?.coupon?.code ?? null,
          item: {
            item_id: productId,
            item_name: productTitle,
            price: Number(data.amount ?? 0),
            quantity: 1,
          },
        });
        setStep("paid");
        return;
      }

      setActiveOrder(data);
      setVerifyingOrderId(data.orderId);

      if (data.paymentUrl) {
        window.location.assign(data.paymentUrl);
        return;
      }

      setStep("awaiting_upi");
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Payment failed");
      setIdempotencyKey(createClientIdempotencyKey());
      setStep("error");
    } finally {
      isSubmittingRef.current = false;
    }
  }, [isBusy, activeOrder, productId, quote, idempotencyKey, productTitle, localDiscounted, numPrice]);

  const handleManualStatusRecheck = useCallback(async () => {
    if (!verifyingOrderId || isBusy) return;
    setStep("verifying");
    setErrorMsg("");
    try {
      const result = await verifyOrderStatus(verifyingOrderId);
      if (result === "pending" || result === "processing") {
        setStep("awaiting_upi");
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : "Payment verification failed"
      );
      setStep("error");
    }
  }, [verifyingOrderId, isBusy, verifyOrderStatus]);

  const handleCopyOrderId = useCallback(async (orderId: string) => {
    try {
      await navigator.clipboard.writeText(orderId);
      trackButtonClick({
        label: "copy_order_id",
        location: "checkout_receipt",
        itemId: productId,
      });
      setCopiedOrderId(true);
      window.setTimeout(() => setCopiedOrderId(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  }, [productId]);

  const displayBase = quote?.basePrice ?? numPrice;
  const displayProductDiscount =
    quote?.productDiscount ?? (hasProductDiscount ? numDiscount : null);
  const displayAfterProductDiscount =
    quote?.priceAfterProductDiscount ?? localDiscounted;
  const displayCoupon = quote?.coupon ?? null;
  const displayTotal = quote?.amount ?? localDiscounted;

  return (
    <div
      ref={overlayRef}
      id="checkout-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Secure ZapUPI Checkout"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      style={{ background: "rgba(0,0,0,0.55)", backdropFilter: "blur(4px)" }}
      onClick={(e) => {
        if (e.target === overlayRef.current && !isBusy) onClose();
      }}
    >
      <div
        id="checkout-modal-panel"
        className="
          absolute bottom-0 sm:bottom-1/2 left-1/2 -translate-x-1/2 sm:translate-y-1/2 bg-white rounded-t-2xl sm:rounded-2xl
          w-full sm:max-w-md
          shadow-xl overflow-hidden max-h-[90vh] overflow-y-auto scrollbar-none
        "
      >
        <style>{`
          @keyframes co-spin { to { transform: rotate(360deg); } }
          .co-spinner {
            width: 20px; height: 20px;
            border: 2px solid #e5e5e5; border-top-color: #0f0f0f;
            border-radius: 50%;
            animation: co-spin 0.7s linear infinite;
            display: inline-block;
          }
        `}</style>

        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-neutral-100 gap-2">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-xs font-medium font-general text-neutral-500">
              {step === "paid" ? "Order Confirmed" : "Secure UPI Checkout"}
            </span>
            <h2 className="text-sm font-semibold text-neutral-900 leading-snug truncate">
              {productTitle}
            </h2>
          </div>
          {!isBusy && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close checkout"
              className="flex items-center justify-center rounded-full bg-neutral-100 hover:bg-neutral-200 transition-colors cursor-pointer p-1.5 shrink-0"
            >
              <HugeiconsIcon icon={Cancel01Icon} size={18} />
            </button>
          )}
        </div>

        {/* Content */}
        <div className="px-5 py-4 flex flex-col gap-4">
          {step === "bill" && (
            <>
              <div className="flex flex-col gap-2">
                {displayCoupon ? (
                  <div className="flex items-center justify-between gap-2 px-3 py-2.5 bg-blue-50 rounded-lg">
                    <span className="text-xs font-semibold text-blue-800 tracking-wide truncate">
                      {displayCoupon.code}
                      <span className="ml-2 font-medium text-blue-700">
                        ({displayCoupon.label})
                      </span>
                    </span>
                    <button
                      id="co-remove-coupon-btn"
                      type="button"
                      onClick={removeCoupon}
                      className="text-xs font-medium text-red-700 hover:text-red-500 underline underline-offset-2 transition-colors cursor-pointer shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <input
                      id="co-coupon-input"
                      value={couponInput}
                      onChange={(e) => {
                        setCouponInput(e.target.value.toUpperCase());
                        setCouponError("");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") applyCoupon();
                      }}
                      placeholder="Have a coupon code?"
                      maxLength={20}
                      type="text"
                      className="px-3 pr-16 py-2 w-full rounded-lg font-general font-medium uppercase text-black/80 text-sm border border-neutral-300 focus:outline-none focus:border-blue-600"
                    />

                    <button
                      id="co-apply-coupon-btn"
                      type="button"
                      onClick={applyCoupon}
                      disabled={!couponInput.trim() || couponLoading}
                      className="
                        absolute right-2.5 top-1/2 -translate-y-1/2
                        text-xs font-medium text-blue-600
                        disabled:opacity-60 transition-colors cursor-pointer disabled:cursor-not-allowed
                      "
                    >
                      {couponLoading ? (
                        <span className="italic">Applying..</span>
                      ) : (
                        "Apply"
                      )}
                    </button>
                  </div>
                )}

                {couponError && (
                  <p className="text-[11px] text-red-500 mt-0.5">
                    {couponError}
                  </p>
                )}
              </div>

              <div className="flex flex-col rounded-xl border border-neutral-100 bg-neutral-50 overflow-hidden">
                <BillRow label="Original Price" value={fmt(displayBase)} />

                {displayProductDiscount != null && displayProductDiscount > 0 && (
                  <BillRow
                    label={`Product Discount (${displayProductDiscount}%)`}
                    value={`− ${fmt(displayBase - displayAfterProductDiscount)}`}
                    accent="blue"
                  />
                )}

                {displayCoupon && (
                  <BillRow
                    label={`Coupon: ${displayCoupon.code} (${displayCoupon.discountPercent}%)`}
                    value={`− ${fmt(displayAfterProductDiscount - displayTotal)}`}
                    accent="blue"
                  />
                )}

                <div className="border-t border-neutral-200 mx-3" />

                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-sm font-semibold text-neutral-900">
                    Total Payable
                  </span>
                  <span className="text-xl font-cabinet font-semibold text-neutral-900 tracking-wide">
                    {fmt(displayTotal)}
                  </span>
                </div>
              </div>

              {displayBase - displayTotal > 0 && (
                <div className="flex items-center gap-2 px-3 py-2 bg-blue-50 rounded-xl border border-blue-100">
                  <HugeiconsIcon icon={PartyIcon} size={18} />
                  <span className="text-[12px] text-blue-800 font-medium">
                    You&apos;re saving{" "}
                    <strong>{fmt(displayBase - displayTotal)}</strong> on this
                    purchase!
                  </span>
                </div>
              )}

              <button
                id="co-pay-now-btn"
                type="button"
                disabled={isBusy || couponLoading}
                onClick={handlePayNow}
                className="
                  w-full py-3.5 rounded-xl text-sm font-semibold
                  bg-neutral-900 text-white
                  hover:bg-neutral-700 active:scale-[0.98]
                  disabled:opacity-60 disabled:cursor-not-allowed
                  transition-all duration-150 cursor-pointer
                  flex items-center justify-center gap-2
                "
              >
                <LockIcon />
                Pay {fmt(displayTotal)} via ZapUPI
              </button>

              <div className="flex items-center font-medium justify-center gap-1.5 text-xs text-neutral-500">
                <HugeiconsIcon icon={RupeeShieldIcon} size={16} />
                Secured by ZapUPI · Instant UPI verification
              </div>
            </>
          )}

          {(step === "creating" || step === "verifying") && (
            <div className="flex flex-col items-center gap-3 py-6">
              <span
                className="co-spinner"
                style={{ width: 32, height: 32, borderWidth: 3 }}
              />
              <p className="text-sm font-general font-medium text-neutral-600 text-center">
                {step === "creating"
                  ? "Creating secure ZapUPI order…"
                  : "Verifying your UPI payment with ZapUPI…"}
              </p>
            </div>
          )}

          {step === "awaiting_upi" && (
            <div className="flex flex-col items-center gap-3 py-3 text-center">
              <span
                className="co-spinner"
                style={{ width: 28, height: 28, borderWidth: 3 }}
              />
              <p className="text-sm font-semibold text-neutral-900 font-general">
                Waiting for UPI payment confirmation
              </p>
              <p className="text-xs text-neutral-500 font-general max-w-xs break-all">
                Order <span className="font-mono">{verifyingOrderId}</span> is
                pending. Complete the UPI payment and we will unlock your file
                automatically once verified.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-2 w-full pt-1">
                {activeOrder?.upiButton && (
                  <a
                    href={activeOrder.upiButton}
                    className="w-full py-2.5 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors text-center"
                  >
                    Open UPI App
                  </a>
                )}

                <button
                  type="button"
                  onClick={handleManualStatusRecheck}
                  className="px-4 py-2 rounded-xl text-xs font-semibold border border-neutral-200 text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer"
                >
                  Check Payment Status
                </button>

                {activeOrder?.paymentUrl && (
                  <a
                    href={activeOrder.paymentUrl}
                    className="px-4 py-2 rounded-xl text-xs font-medium text-blue-600 hover:underline"
                  >
                    Reopen ZapUPI
                  </a>
                )}
              </div>
            </div>
          )}

          {step === "paid" && receipt && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col items-center text-center gap-1.5 py-2">
                <HugeiconsIcon
                  icon={CheckmarkCircle02Icon}
                  size={36}
                  className="text-emerald-600"
                />
                <p className="text-base font-general font-bold tracking-tight text-neutral-900">
                  Payment Verified!
                </p>
                <p className="text-xs font-general text-neutral-500">
                  Your purchase is confirmed and ready to download.
                </p>
              </div>

              <div className="flex flex-col rounded-xl border border-neutral-200 bg-neutral-50 divide-y divide-neutral-200/80 text-xs font-general">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                  <span className="text-neutral-500 font-medium">Order ID</span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <code className="font-mono text-neutral-900 bg-white border border-neutral-200 px-2 py-0.5 rounded break-all">
                      {receipt.orderId}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopyOrderId(receipt.orderId)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-neutral-200/80 hover:bg-neutral-300 text-neutral-800 cursor-pointer shrink-0"
                    >
                      <HugeiconsIcon
                        icon={
                          copiedOrderId ? CheckmarkCircle02Icon : Copy01Icon
                        }
                        size={12}
                      />
                      <span>{copiedOrderId ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <span className="text-neutral-500 font-medium">Product</span>
                  <span className="text-neutral-900 font-medium text-right truncate max-w-[200px]">
                    {receipt.productTitle || productTitle}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <span className="text-neutral-500 font-medium">
                    Amount Paid
                  </span>
                  <span className="text-neutral-900 font-semibold">
                    {fmt(receipt.amountPaid ?? displayTotal)}
                  </span>
                </div>

                {receipt.paidAt && (
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                    <span className="text-neutral-500 font-medium">
                      Payment Date
                    </span>
                    <span className="text-neutral-900 font-medium text-right">
                      {new Intl.DateTimeFormat("en-IN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(receipt.paidAt))}
                    </span>
                  </div>
                )}

                {receipt.utr && (
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                    <span className="text-neutral-500 font-medium">UTR</span>
                    <code className="font-mono text-neutral-800">
                      {receipt.utr}
                    </code>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onPaymentSuccess(receipt.saleId, receipt.orderId)
                  }
                  className="w-full py-3 rounded-xl text-sm font-semibold font-general bg-blue-500 text-white hover:bg-blue-600 transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  <HugeiconsIcon icon={Download01Icon} size={17} />
                  <span>Download Your File</span>
                </button>

                <Link
                  href="/orders"
                  onClick={onClose}
                  className="w-full py-2.5 rounded-xl text-xs font-semibold font-general text-center border border-neutral-200 text-neutral-700 hover:bg-neutral-50 transition-colors"
                >
                  View in Order History
                </Link>
              </div>
            </div>
          )}

          {step === "error" && (
            <div className="flex flex-col items-center gap-4 py-4">
              <div className="text-center flex flex-col gap-1">
                <p className="text-sm font-semibold text-neutral-900">
                  Payment Failed
                </p>
                <p className="text-xs text-red-500 max-w-[280px] mx-auto">
                  {errorMsg || "An error occurred. Please try again."}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {verifyingOrderId && (
                  <button
                    type="button"
                    onClick={handleManualStatusRecheck}
                    className="px-4 py-2 rounded-xl text-xs font-semibold border border-neutral-200 text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer"
                  >
                    Recheck Status
                  </button>
                )}
                <button
                  id="co-retry-btn"
                  type="button"
                  onClick={() => {
                    setVerifyingOrderId(null);
                    setActiveOrder(null);
                    setIdempotencyKey(createClientIdempotencyKey());
                    setStep("bill");
                  }}
                  className="px-5 py-2 rounded-xl text-xs font-semibold bg-neutral-900 text-white hover:bg-neutral-700 transition-colors cursor-pointer"
                >
                  Try Again
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function BillRow({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: "blue";
}) {
  const valueColor = accent === "blue" ? "#5c85f6ff" : "#111827";
  return (
    <div className="flex items-center justify-between px-4 py-2.5">
      <span className="text-xs text-neutral-500 max-w-[55%] leading-snug font-medium">
        {label}
      </span>
      <span
        className="text-xs font-medium text-right"
        style={{ color: valueColor }}
      >
        {value}
      </span>
    </div>
  );
}

function LockIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}
