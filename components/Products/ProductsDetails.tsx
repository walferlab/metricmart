"use client";

import { Suspense, useState, useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import CheckoutModal from "@/components/Payments/CheckoutModal";
import DownloadModal from "@/components/Download/DownloadModal";
import { trackBeginCheckout, trackButtonClick } from "@/lib/analytics";

export interface PropertyItem {
  label: string;
  value: string | number;
}

export interface ProductDetailsProps {
  title?: string;
  description?: string;
  price?: string | number;
  discount?: string | number;
  properties?: PropertyItem[] | Record<string, string | number>;
  productId?: string;
  /** Set by the server when a valid purchase cookie exists for this product. */
  existingSaleId?: string | null;
}

function ZapUpiCheckoutController({
  productId,
  title,
  price,
  discount,
  purchasedSaleId,
  purchasedOrderId,
  onPaymentSuccess,
}: {
  productId: string;
  title?: string;
  price: string | number;
  discount?: string | number;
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
    Boolean(zapOrderFromUrl)
  );
  const [isDownloadOpen, setIsDownloadOpen] = useState(false);

  const clearZapOrderParam = useCallback(() => {
    if (!searchParams.get("zap_order") && !searchParams.get("order_id") && !searchParams.get("utr")) {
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
      setIsDownloadOpen(true);
      clearZapOrderParam();
    },
    [clearZapOrderParam, onPaymentSuccess]
  );

  const handleCloseCheckout = useCallback(() => {
    setIsCheckoutOpen(false);
    clearZapOrderParam();
  }, [clearZapOrderParam]);

  return (
    <>
      {purchasedSaleId ? (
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
          className="
            w-full py-3 rounded-xl text-sm
            bg-blue-500 text-white font-general font-semibold
            hover:bg-blue-600 active:scale-[0.98] transition-all duration-150 cursor-pointer
            flex items-center justify-center gap-2
          "
        >
          <DownloadSvg />
          Download Your File
        </button>
      ) : (
        <button
          id="buy-now-btn"
          type="button"
          onClick={() => {
            const rawNum = parseFloat(String(price).replace(/[^0-9.]/g, "")) || 0;
            const discNum = parseFloat(String(discount || "0").replace(/[^0-9.]/g, "")) || 0;
            const finalVal =
              discNum > 0
                ? Math.max(0, Math.round((rawNum - (rawNum * discNum) / 100) * 100) / 100)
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
          className="
            w-full py-3 rounded-xl text-sm font-semibold
            bg-neutral-900 text-white
            hover:bg-neutral-700 active:scale-[0.98]
            transition-all duration-150 cursor-pointer
            flex items-center justify-center gap-2
          "
        >
          <LockSvg />
          Buy Now
        </button>
      )}

      <CheckoutModal
        isOpen={isCheckoutOpen}
        onClose={handleCloseCheckout}
        onPaymentSuccess={handleSuccess}
        productId={productId}
        productTitle={title ?? "Product"}
        price={price}
        discount={discount}
        initialOrderId={zapOrderFromUrl}
      />

      {purchasedSaleId && (
        <DownloadModal
          isOpen={isDownloadOpen}
          onClose={() => setIsDownloadOpen(false)}
          saleId={purchasedSaleId}
          orderId={purchasedOrderId}
          productTitle={title ?? "Product"}
        />
      )}
    </>
  );
}

const ProductDetails = ({
  title,
  description,
  price,
  discount,
  properties,
  productId,
  existingSaleId,
}: ProductDetailsProps) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [purchasedSaleId, setPurchasedSaleId] = useState<string | null>(
    existingSaleId ?? null
  );
  const [purchasedOrderId, setPurchasedOrderId] = useState<string | null>(null);

  const numPrice = parseFloat(String(price || "").replace(/[^0-9.]/g, ""));
  const numDiscount = parseFloat(
    String(discount || "").replace(/[^0-9.]/g, "")
  );
  const hasDiscount =
    !isNaN(numPrice) && !isNaN(numDiscount) && numDiscount > 0;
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

  const propertyList: PropertyItem[] = Array.isArray(properties)
    ? properties
    : properties && typeof properties === "object"
      ? Object.entries(properties).map(([label, value]) => ({ label, value }))
      : [];

  const isLongDescription = Boolean(description && description.length > 140);
  const displayedDescription =
    isLongDescription && !isExpanded
      ? `${description?.slice(0, 140).trim()}...`
      : description;

  return (
    <div className="flex flex-col gap-4 max-w-md w-full font-general text-neutral-950">
      <div className="flex flex-col gap-1.5">
        {title && (
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight font-general text-neutral-950 leading-snug">
            {title}
          </h1>
        )}
        {(price || calculatedDiscountedPrice) && (
          <div className="flex items-center gap-2">
            <span className="text-2xl font-semibold text-blue-500 font-cabinet">
              {calculatedDiscountedPrice || price}
            </span>
            {calculatedDiscountedPrice && price && (
              <span className="text-sm text-zinc-500 line-through font-general font-medium">
                {price}
              </span>
            )}
            {discount && (
              <span className="text-[11px] font-medium font-cabinet tracking-wide text-blue-700 bg-blue-100/80 px-2 py-0.5 rounded-md border border-blue-200/60">
                {typeof discount === "number" ? `${discount}% OFF` : discount}
              </span>
            )}
          </div>
        )}
      </div>

      {description && (
        <>
          <hr className="border-neutral-300" />
          <div className="flex flex-col gap-1 text-sm tracking-wide text-neutral-600">
            <p className="transition-all duration-200 font-general font-medium">
              {displayedDescription}
            </p>
            {isLongDescription && (
              <button
                type="button"
                onClick={() => setIsExpanded(!isExpanded)}
                className="self-start mt-0.5 text-xs font-medium font-cabinet text-neutral-950 hover:text-neutral-800 underline underline-offset-4 cursor-pointer transition-colors"
              >
                {isExpanded ? "View less" : "View more"}
              </button>
            )}
          </div>
        </>
      )}

      {propertyList.length > 0 && (
        <>
          <hr className="border-neutral-300" />
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium font-general text-neutral-500">
              Everything you need to know
            </span>
            <div className="flex flex-col divide-y divide-neutral-300 border border-neutral-300 rounded-xl bg-white/60 overflow-hidden">
              {propertyList.map((prop, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between py-2 px-3 text-sm transition-colors hover:bg-neutral-50/60"
                >
                  <span className="text-neutral-700 font-medium font-general">
                    {prop.label}
                  </span>
                  <span className="text-neutral-950 font-medium text-right font-general">
                    {prop.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {productId && price && (
        <>
          <hr className="border-neutral-100" />
          <Suspense
            fallback={
              <div className="w-full h-11 rounded-xl bg-neutral-200 animate-pulse" />
            }
          >
            <ZapUpiCheckoutController
              productId={productId}
              title={title}
              price={price}
              discount={discount}
              purchasedSaleId={purchasedSaleId}
              purchasedOrderId={purchasedOrderId}
              onPaymentSuccess={(saleId, orderId) => {
                setPurchasedSaleId(saleId);
                if (orderId) setPurchasedOrderId(orderId);
              }}
            />
          </Suspense>
        </>
      )}
    </div>
  );
};

function DownloadSvg() {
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
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}

function LockSvg() {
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

export default ProductDetails;
