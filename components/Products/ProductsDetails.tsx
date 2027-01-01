"use client";

import { Suspense, useMemo, useState, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  CheckmarkBadge01Icon,
  Download01Icon,
  FlashIcon,
  Loading03Icon,
  Shield01Icon,
  ShoppingBag02Icon,
  StarIcon,
  Store01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import CheckoutModal from "@/components/Payments/CheckoutModal";
import DownloadModal from "@/components/Download/DownloadModal";
import { trackBeginCheckout, trackButtonClick } from "@/lib/analytics";
import { safeParseJsonResponse } from "@/lib/payments/http";
import type { ProductPricingType } from "@/lib/products/types";

export interface PropertyItem {
  label: string;
  value: string | number;
}

export interface ProductDetailsProps {
  title?: string;
  description?: string;
  price?: string | number;
  discount?: string | number;
  pricingType?: ProductPricingType;
  suggestedPrice?: number | null;
  avgRating?: number | null;
  reviewCount?: number;
  storeName?: string | null;
  storeHandle?: string | null;
  properties?: PropertyItem[] | Record<string, string | number>;
  productId?: string;
  existingSaleId?: string | null;
}

const MAX_PWYW_AMOUNT = 100000;

function formatDisplayStoreName(
  storeName?: string | null,
  storeHandle?: string | null
): string | null {
  const cleanedName = storeName?.trim().replace(/^@+/, "");
  if (cleanedName) return cleanedName;
  const cleanedHandle = storeHandle?.trim().replace(/^@+/, "");
  if (cleanedHandle) return cleanedHandle;
  return null;
}

function buildPwywPresets(
  minPrice: number,
  suggestedPrice: number | null
): Array<{ amount: number; label: string }> {
  const candidates = new Set<number>();
  candidates.add(minPrice);
  if (suggestedPrice !== null && suggestedPrice >= minPrice && suggestedPrice <= MAX_PWYW_AMOUNT) {
    candidates.add(suggestedPrice);
  }
  const anchors = [49, 99, 199, 499, 999];
  for (const val of anchors) {
    if (candidates.size >= 4) break;
    if (val >= minPrice && val <= MAX_PWYW_AMOUNT) {
      candidates.add(val);
    }
  }
  return Array.from(candidates)
    .sort((a, b) => a - b)
    .slice(0, 4)
    .map((amount) => ({
      amount,
      label: `₹${amount.toLocaleString("en-IN")}`,
    }));
}

function GetForFreeButton({
  productId,
  label = "Get for Free",
}: {
  productId: string;
  label?: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClaimFreeOrder = useCallback(async () => {
    setLoading(true);
    setError(null);
    trackButtonClick({
      label: "get_for_free",
      location: "product_details",
      itemId: productId,
    });

    try {
      const res = await fetch("/api/orders/free", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId }),
      });
      const parsed = await safeParseJsonResponse<{
        orderId?: string;
        error?: string;
      }>(res);

      if (parsed.ok && parsed.data?.orderId) {
        router.push(`/orders/${encodeURIComponent(parsed.data.orderId)}`);
        return;
      }

      setError(
        parsed.data?.error ??
          "Could not complete your free order right now. Please try again."
      );
    } catch {
      setError("Network error while claiming this item. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [productId, router]);

  return (
    <div className="flex flex-col gap-2.5 w-full">
      <button
        id="get-for-free-btn"
        type="button"
        onClick={() => void handleClaimFreeOrder()}
        disabled={loading}
        className="w-full h-12 rounded-full text-[15px] font-semibold bg-apple-blue hover:bg-apple-blue-hover text-white transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-65 disabled:cursor-not-allowed"
      >
        {loading ? (
          <>
            <HugeiconsIcon
              icon={Loading03Icon}
              size={18}
              strokeWidth={1.6}
              className="animate-spin"
            />
            <span>Setting up order...</span>
          </>
        ) : (
          <>
            <HugeiconsIcon icon={Download01Icon} size={18} strokeWidth={1.6} />
            <span>{label}</span>
          </>
        )}
      </button>

      {error && (
        <p
          role="alert"
          className="text-xs font-medium text-apple-red bg-apple-red-soft rounded-2xl px-4 py-2.5"
        >
          {error}
        </p>
      )}
    </div>
  );
}

function CheckoutController({
  productId,
  title,
  price,
  discount,
  pricingType,
  isFree,
  isPwyw,
  customAmount,
  customAmountValid,
  customAmountError,
  purchasedSaleId,
  purchasedOrderId,
  onPaymentSuccess,
}: {
  productId: string;
  title?: string;
  price: string | number;
  discount?: string | number;
  pricingType?: ProductPricingType;
  isFree: boolean;
  isPwyw: boolean;
  customAmount: number | null;
  customAmountValid: boolean;
  customAmountError: string | null;
  purchasedSaleId: string | null;
  purchasedOrderId: string | null;
  onPaymentSuccess: (saleId: string, orderId?: string) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const rawOrderParam =
    searchParams.get("order_id") || searchParams.get("zap_order");
  const zapOrderFromUrl = rawOrderParam ? rawOrderParam.split("?")[0].trim() : null;

  const [isCheckoutOpen, setIsCheckoutOpen] = useState(
    Boolean(!isFree && zapOrderFromUrl)
  );
  const [isDownloadOpen, setIsDownloadOpen] = useState(false);

  const clearOrderParam = useCallback(() => {
    if (
      !searchParams.get("zap_order") &&
      !searchParams.get("order_id") &&
      !searchParams.get("utr")
    ) {
      return;
    }
    const next = new URLSearchParams(searchParams.toString());
    next.delete("zap_order");
    next.delete("order_id");
    next.delete("utr");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [pathname, router, searchParams]);

  const handleSuccess = useCallback(
    (saleId: string, orderId?: string) => {
      onPaymentSuccess(saleId, orderId);
      setIsCheckoutOpen(false);
      clearOrderParam();
      if (orderId) {
        router.push(`/orders/${encodeURIComponent(orderId)}`);
        return;
      }
      setIsDownloadOpen(true);
    },
    [clearOrderParam, onPaymentSuccess, router]
  );

  const handleCloseCheckout = useCallback(() => {
    setIsCheckoutOpen(false);
    clearOrderParam();
  }, [clearOrderParam]);

  if (purchasedSaleId) {
    return (
      <>
        <button
          id="open-download-modal-btn"
          type="button"
          onClick={() => {
            trackButtonClick({
              label: "open_download_modal",
              location: "product_details",
              itemId: productId,
            });
            setIsDownloadOpen(true);
          }}
          className="w-full h-12 rounded-full text-[15px] bg-apple-blue text-white font-semibold hover:bg-apple-blue-hover transition-colors cursor-pointer flex items-center justify-center gap-2"
        >
          <HugeiconsIcon icon={Download01Icon} size={18} strokeWidth={1.6} />
          <span>Download File</span>
        </button>

        <DownloadModal
          isOpen={isDownloadOpen}
          onClose={() => setIsDownloadOpen(false)}
          saleId={purchasedSaleId}
          orderId={purchasedOrderId}
          productTitle={title ?? "Product"}
        />
      </>
    );
  }

  if (isFree) {
    return <GetForFreeButton productId={productId} />;
  }

  // PWYW buyer chose ₹0 (valid only when DB minimum price is ₹0)
  if (isPwyw && customAmountValid && customAmount === 0) {
    return <GetForFreeButton productId={productId} label="Get for Free" />;
  }

  const buyButtonDisabled = isPwyw && (!customAmountValid || customAmount === null);
  const buyButtonLabel = isPwyw
    ? customAmountValid && customAmount !== null && customAmount > 0
      ? `Pay ₹${customAmount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
      : "Enter an amount"
    : "Buy Now";

  return (
    <>
      <div className="flex flex-col gap-2 w-full">
        <button
          id="buy-now-btn"
          type="button"
          disabled={buyButtonDisabled}
          onClick={() => {
            if (buyButtonDisabled) return;
            const rawNum =
              parseFloat(String(price).replace(/[^0-9.]/g, "")) || 0;
            const discNum =
              parseFloat(String(discount || "0").replace(/[^0-9.]/g, "")) || 0;
            const finalVal = isPwyw
              ? (customAmount ?? rawNum)
              : discNum > 0
                ? Math.max(
                    0,
                    Math.round((rawNum - (rawNum * discNum) / 100) * 100) / 100
                  )
                : rawNum;
            trackBeginCheckout({
              value: finalVal,
              item: {
                item_id: productId,
                item_name: title ?? "Product",
                price: finalVal,
                quantity: 1,
              },
            });
            setIsCheckoutOpen(true);
          }}
          className="w-full h-12 rounded-full text-[15px] font-semibold bg-apple-blue text-white hover:bg-apple-blue-hover transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-55 disabled:cursor-not-allowed"
        >
          <HugeiconsIcon
            icon={ShoppingBag02Icon}
            size={18}
            strokeWidth={1.6}
          />
          <span>{buyButtonLabel}</span>
        </button>

        {isPwyw && customAmountError && (
          <p role="alert" className="text-xs font-medium text-apple-red px-1">
            {customAmountError}
          </p>
        )}
      </div>

      <CheckoutModal
        isOpen={isCheckoutOpen}
        onClose={handleCloseCheckout}
        onPaymentSuccess={handleSuccess}
        productId={productId}
        productTitle={title ?? "Product"}
        price={isPwyw ? (customAmount ?? price) : price}
        discount={isPwyw ? undefined : discount}
        pricingType={pricingType}
        customAmount={isPwyw ? customAmount : null}
        initialOrderId={zapOrderFromUrl}
      />
    </>
  );
}

const ProductDetails = ({
  title,
  description,
  price,
  discount,
  pricingType,
  suggestedPrice = null,
  avgRating = null,
  reviewCount = 0,
  storeName,
  storeHandle,
  properties,
  productId,
  existingSaleId,
}: ProductDetailsProps) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [purchasedSaleId, setPurchasedSaleId] = useState<string | null>(
    existingSaleId ?? null
  );
  const [purchasedOrderId, setPurchasedOrderId] = useState<string | null>(null);

  const rawNumPrice = parseFloat(String(price ?? "").replace(/[^0-9.]/g, ""));
  const numPrice = Number.isFinite(rawNumPrice) ? rawNumPrice : 0;
  const isPwyw = pricingType === "pay_what_you_want";
  const isFree =
    pricingType === "free" ||
    (!isPwyw &&
      (pricingType == null || pricingType === undefined) &&
      !isNaN(rawNumPrice) &&
      rawNumPrice <= 0);

  const cleanSuggested =
    suggestedPrice != null && Number.isFinite(Number(suggestedPrice))
      ? Math.max(numPrice, Math.round(Number(suggestedPrice) * 100) / 100)
      : null;

  const [pwywInput, setPwywInput] = useState<string>(() => {
    if (!isPwyw) return "";
    if (cleanSuggested !== null && cleanSuggested > 0) {
      return String(cleanSuggested);
    }
    return String(Math.max(0, numPrice));
  });

  const pwywParsed = useMemo(() => {
    if (!isPwyw) {
      return { value: null, valid: true, error: null as string | null };
    }
    const trimmed = pwywInput.trim();
    if (trimmed === "") {
      return {
        value: null,
        valid: false,
        error:
          numPrice > 0
            ? `Enter ₹${numPrice} or more.`
            : "Enter ₹0 or any amount you'd like to pay.",
      };
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return {
        value: null,
        valid: false,
        error: "Enter a valid amount.",
      };
    }
    const rounded = Math.round(parsed * 100) / 100;
    if (rounded < numPrice) {
      return {
        value: rounded,
        valid: false,
        error: `Minimum amount is ₹${numPrice}.`,
      };
    }
    if (rounded > MAX_PWYW_AMOUNT) {
      return {
        value: rounded,
        valid: false,
        error: "Amount cannot exceed ₹1,00,000.",
      };
    }
    return { value: rounded, valid: true, error: null as string | null };
  }, [isPwyw, pwywInput, numPrice]);

  const pwywPresets = useMemo(
    () => (isPwyw ? buildPwywPresets(numPrice, cleanSuggested) : []),
    [isPwyw, numPrice, cleanSuggested]
  );

  const numDiscount = parseFloat(
    String(discount || "").replace(/[^0-9.]/g, "")
  );
  const hasDiscount =
    !isFree &&
    !isPwyw &&
    !isNaN(numPrice) &&
    !isNaN(numDiscount) &&
    numDiscount > 0;
  const isPercentage =
    String(discount || "").includes("%") || numDiscount <= 100;

  const calculatedDiscountedPrice = hasDiscount
    ? `₹${Math.max(
        0,
        isPercentage
          ? numPrice - (numPrice * numDiscount) / 100
          : numPrice - numDiscount
      ).toFixed(2)}`
    : null;

  const displayStoreName = formatDisplayStoreName(storeName, storeHandle);
  const cleanHandle = storeHandle?.trim().replace(/^@+/, "") || null;
  const hasRating =
    avgRating !== null && avgRating !== undefined && reviewCount > 0;

  const propertyList: PropertyItem[] = Array.isArray(properties)
    ? properties
    : properties && typeof properties === "object"
      ? Object.entries(properties).map(([label, value]) => ({ label, value }))
      : [];

  const isLongDescription = Boolean(description && description.length > 220);
  const displayedDescription =
    isLongDescription && !isExpanded
      ? `${description?.slice(0, 220).trim()}...`
      : description;

  return (
    <div className="flex flex-col gap-6 w-full max-w-xl text-ink-primary">
      <div className="flex flex-col gap-3">
        {(displayStoreName || hasRating) && (
          <div className="flex flex-wrap items-center gap-2">
            {displayStoreName &&
              (cleanHandle ? (
                <Link
                  href={`/@${cleanHandle}`}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-surface-secondary hover:bg-[#EAEAEF] text-xs font-medium text-ink-primary transition-colors"
                >
                  <HugeiconsIcon
                    icon={Store01Icon}
                    size={13}
                    strokeWidth={1.6}
                    className="text-ink-secondary"
                  />
                  <span>{displayStoreName}</span>
                </Link>
              ) : (
                <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-surface-secondary text-xs font-medium text-ink-primary">
                  <HugeiconsIcon
                    icon={Store01Icon}
                    size={13}
                    strokeWidth={1.6}
                    className="text-ink-secondary"
                  />
                  <span>{displayStoreName}</span>
                </span>
              ))}

            {hasRating && (
              <a
                href="#reviews"
                className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-surface-secondary hover:bg-[#EAEAEF] text-xs font-medium text-ink-primary tabular-nums transition-colors"
              >
                <HugeiconsIcon
                  icon={StarIcon}
                  size={13}
                  strokeWidth={1.6}
                  className="text-amber-500 fill-amber-500"
                />
                <span>{avgRating!.toFixed(1)}</span>
                <span className="text-ink-secondary">({reviewCount})</span>
              </a>
            )}
          </div>
        )}

        {title && (
          <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.03em] text-ink-primary leading-[1.15] break-words min-w-0">
            {title}
          </h1>
        )}

        {(isFree || price !== undefined || calculatedDiscountedPrice) && (
          <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
            {isFree ? (
              <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-[#0071E3]/[0.08] text-[#0071E3] text-sm font-semibold">
                Free
              </span>
            ) : isPwyw ? (
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-ink-primary tabular-nums">
                  {numPrice > 0 ? `From ₹${numPrice}` : "Pay what you want"}
                </span>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#0071E3]/[0.08] text-[#0071E3] text-xs font-semibold">
                  {numPrice > 0 ? "Name your price" : "₹0+"}
                </span>
              </div>
            ) : (
              <>
                <span className="text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-ink-primary tabular-nums">
                  {calculatedDiscountedPrice || price}
                </span>
                {calculatedDiscountedPrice && price && (
                  <span className="text-sm font-medium text-ink-muted line-through tabular-nums">
                    {price}
                  </span>
                )}
                {discount && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-apple-green-soft text-apple-green text-xs font-semibold">
                    {typeof discount === "number"
                      ? `${discount}% off`
                      : `${discount} off`}
                  </span>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Pay What You Want selector (only when not already purchased) */}
      {isPwyw && !purchasedSaleId && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="pwyw-amount-input"
              className="text-xs font-semibold text-[#1D1D1F]"
            >
              Name a fair price
            </label>
            <span className="text-xs font-medium text-[#6E6E73] tabular-nums">
              {cleanSuggested !== null && cleanSuggested > numPrice
                ? `Suggested ₹${cleanSuggested}`
                : numPrice > 0
                  ? `Minimum ₹${numPrice}`
                  : "Enter ₹0 or more"}
            </span>
          </div>

          <div className="relative flex items-center">
            <span className="absolute left-4 z-10 text-sm font-semibold text-[#6E6E73] pointer-events-none">
              ₹
            </span>
            <input
              id="pwyw-amount-input"
              type="number"
              inputMode="decimal"
              min={numPrice}
              max={MAX_PWYW_AMOUNT}
              step="1"
              value={pwywInput}
              onChange={(e) => setPwywInput(e.target.value)}
              placeholder={String(cleanSuggested ?? numPrice)}
              className="w-full h-11 pl-8 pr-4 rounded-full bg-[#F5F5F7] focus:bg-white border border-black/10 focus:border-[#0071E3] outline-none ring-0 shadow-none text-sm font-semibold text-[#1D1D1F] placeholder:text-[#86868B] tabular-nums transition-colors"
            />
          </div>

          {pwywPresets.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              {pwywPresets.map((preset) => {
                const isSelected =
                  pwywParsed.valid && pwywParsed.value === preset.amount;
                return (
                  <button
                    key={preset.amount}
                    type="button"
                    onClick={() => setPwywInput(String(preset.amount))}
                    className={`h-8 px-3.5 rounded-full text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[#1D1D1F] text-white"
                        : "bg-[#F5F5F7] hover:bg-[#ECECF0] text-[#1D1D1F]"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {productId && (
        <div className="flex flex-col gap-3.5">
          <Suspense
            fallback={
              <div className="w-full h-12 rounded-full bg-surface-secondary animate-pulse" />
            }
          >
            <CheckoutController
              productId={productId}
              title={title}
              price={price ?? 0}
              discount={discount}
              pricingType={pricingType}
              isFree={isFree}
              isPwyw={isPwyw}
              customAmount={pwywParsed.value}
              customAmountValid={pwywParsed.valid}
              customAmountError={pwywParsed.error}
              purchasedSaleId={purchasedSaleId}
              purchasedOrderId={purchasedOrderId}
              onPaymentSuccess={(saleId, orderId) => {
                setPurchasedSaleId(saleId);
                if (orderId) setPurchasedOrderId(orderId);
              }}
            />
          </Suspense>

          <div className="flex flex-nowrap items-center justify-between sm:justify-start gap-2 sm:gap-5 text-[11px] sm:text-xs font-medium text-[#6E6E73] pt-0.5">
            <span className="inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0">
              <HugeiconsIcon
                icon={FlashIcon}
                size={14}
                strokeWidth={1.7}
                className="text-[#86868B] shrink-0"
              />
              Instant
            </span>
            <span className="inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0">
              <HugeiconsIcon
                icon={Shield01Icon}
                size={14}
                strokeWidth={1.7}
                className="text-[#86868B] shrink-0"
              />
              Secure
            </span>
            <span className="inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0">
              <HugeiconsIcon
                icon={CheckmarkBadge01Icon}
                size={14}
                strokeWidth={1.7}
                className="text-[#86868B] shrink-0"
              />
              Verified
            </span>
          </div>
        </div>
      )}

      {description && (
        <div className="flex flex-col gap-2 pt-5 border-t border-black/[0.08]">
          <h2 className="text-sm font-semibold tracking-[-0.01em] text-ink-primary">
            Overview
          </h2>
          <p className="text-sm font-medium leading-relaxed text-ink-body whitespace-pre-line">
            {displayedDescription}
          </p>
          {isLongDescription && (
            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="self-start h-8 px-3.5 rounded-full bg-surface-secondary hover:bg-[#EAEAEF] text-xs font-semibold text-ink-primary cursor-pointer transition-colors mt-1"
            >
              {isExpanded ? "Show less" : "Read more"}
            </button>
          )}
        </div>
      )}

      {propertyList.length > 0 && (
        <div className="flex flex-col gap-2.5 pt-5 border-t border-black/[0.08]">
          <h2 className="text-sm font-semibold tracking-[-0.01em] text-ink-primary">
            Included details
          </h2>
          <div className="flex flex-col divide-y divide-black/[0.06] border-y border-black/[0.06]">
            {propertyList.map((prop, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-4 py-3 text-sm"
              >
                <span className="font-medium text-ink-secondary">{prop.label}</span>
                <span className="text-ink-primary font-semibold text-right">
                  {prop.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default ProductDetails;
