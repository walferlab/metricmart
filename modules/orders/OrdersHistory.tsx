"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Download01Icon,
  Edit02Icon,
  Loading03Icon,
  PackageIcon,
  RefreshIcon,
  Search01Icon,
  ShoppingBag02Icon,
  StarIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import DownloadModal from "@/components/Download/DownloadModal";
import ReviewModal from "@/components/Reviews/ReviewModal";
import { safeParseJsonResponse } from "@/lib/payments/http";
import { getOptimizedImageUrl } from "@/lib/products/images";
import { trackButtonClick } from "@/lib/analytics";
import type { OrderHistoryItem } from "@/app/api/orders/route";

type OrderFilter = "all" | "paid" | "free";

const STATUS_LABELS: Record<string, { label: string; className: string }> = {
  paid: { label: "Paid", className: "bg-apple-green-soft text-apple-green" },
  completed: {
    label: "Claimed",
    className: "bg-apple-green-soft text-apple-green",
  },
  pending: {
    label: "Pending",
    className: "bg-apple-amber-soft text-apple-amber",
  },
  processing: {
    label: "Processing",
    className: "bg-[#E8F2FC] text-apple-blue",
  },
  failed: { label: "Failed", className: "bg-apple-red-soft text-apple-red" },
  expired: {
    label: "Expired",
    className: "bg-surface-secondary text-ink-secondary",
  },
  refunded: {
    label: "Refunded",
    className: "bg-surface-secondary text-ink-secondary",
  },
};

const ORDERS_QUERY_KEY = ["orders", "history"] as const;

async function fetchOrdersHistory(
  signal?: AbortSignal
): Promise<OrderHistoryItem[]> {
  const res = await fetch("/api/orders", { cache: "no-store", signal });
  const parsed = await safeParseJsonResponse<{
    orders?: OrderHistoryItem[];
    error?: string;
  }>(res);
  if (!res.ok || parsed.isNonJson) {
    throw new Error(parsed.data?.error ?? "Unable to load orders right now.");
  }
  return parsed.data?.orders ?? [];
}

function FindOrderModal({
  isOpen,
  onClose,
  onRestored,
}: {
  isOpen: boolean;
  onClose: () => void;
  onRestored: () => void;
}) {
  const [orderId, setOrderId] = useState("");
  const [phone, setPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);
    setSubmitting(true);

    try {
      const res = await fetch("/api/orders/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: orderId.trim(), phone: phone.trim() }),
      });
      const parsed = await safeParseJsonResponse<{
        ok?: boolean;
        error?: string;
      }>(res);

      if (!parsed.ok || parsed.isNonJson || !parsed.data?.ok) {
        setError(
          parsed.data?.error ??
            "Could not find a matching order. Please check your details."
        );
        return;
      }

      setSuccess(true);
      onRestored();
      window.setTimeout(() => {
        setOrderId("");
        setPhone("");
        setSuccess(false);
        onClose();
      }, 900);
    } catch {
      setError("Network error while looking up your order.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-80 flex items-end sm:items-center justify-center bg-black/30 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="find-order-title"
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-black/[0.08] shadow-[0_24px_60px_rgba(0,0,0,0.14)] overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 px-6 pt-6 pb-4 border-b border-black/[0.06]">
          <div>
            <h2
              id="find-order-title"
              className="text-lg font-semibold tracking-[-0.02em] text-ink-primary"
            >
              Find Order
            </h2>
            <p className="text-xs text-ink-secondary mt-0.5">
              Restore a past purchase using your Order ID and checkout phone.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full bg-surface-secondary hover:bg-[#EAEAEF] inline-flex items-center justify-center text-ink-primary cursor-pointer shrink-0 transition-colors"
          >
            <HugeiconsIcon icon={Cancel01Icon} size={16} strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-secondary">
            Order ID
            <input
              type="text"
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              required
              placeholder="e.g. MM..."
              className="h-10 px-4 rounded-xl bg-surface-secondary border border-black/10 focus:bg-white focus:border-[#0071E3] text-sm text-ink-primary placeholder:text-ink-muted outline-none ring-0 shadow-none transition-colors"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-secondary">
            Phone number used at checkout
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
              placeholder="10-digit mobile number"
              className="h-10 px-4 rounded-xl bg-surface-secondary border border-black/10 focus:bg-white focus:border-[#0071E3] text-sm text-ink-primary placeholder:text-ink-muted outline-none ring-0 shadow-none tabular-nums transition-colors"
            />
          </label>

          {error && (
            <p
              role="alert"
              className="text-xs font-medium text-apple-red bg-apple-red-soft rounded-xl px-3.5 py-2.5"
            >
              {error}
            </p>
          )}

          {success && (
            <p
              role="status"
              className="text-xs font-medium text-apple-green bg-apple-green-soft rounded-xl px-3.5 py-2.5 inline-flex items-center gap-1.5"
            >
              <HugeiconsIcon
                icon={CheckmarkCircle02Icon}
                size={15}
                strokeWidth={1.5}
              />
              Order restored.
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-5 rounded-full bg-surface-secondary hover:bg-[#EAEAEF] text-ink-primary text-sm font-medium cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-10 px-6 rounded-full bg-apple-blue hover:bg-apple-blue-hover text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
            >
              {submitting && (
                <HugeiconsIcon
                  icon={Loading03Icon}
                  size={15}
                  strokeWidth={1.5}
                  className="animate-spin"
                />
              )}
              <span>{submitting ? "Searching..." : "Restore Order"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function OrdersHistory() {
  const queryClient = useQueryClient();
  const {
    data: orders = [],
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useQuery({
    queryKey: ORDERS_QUERY_KEY,
    queryFn: ({ signal }) => fetchOrdersHistory(signal),
    staleTime: 2 * 60_000,
    gcTime: 15 * 60_000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });

  const [filter, setFilter] = useState<OrderFilter>("all");
  const [isFindModalOpen, setIsFindModalOpen] = useState(false);
  const [refreshingOrderId, setRefreshingOrderId] = useState<string | null>(
    null
  );
  const [freeDownloadingId, setFreeDownloadingId] = useState<string | null>(
    null
  );
  const [downloadTarget, setDownloadTarget] = useState<{
    saleId: string;
    orderId: string;
    title: string;
  } | null>(null);
  const [reviewTarget, setReviewTarget] = useState<OrderHistoryItem | null>(
    null
  );

  const filteredOrders = useMemo(() => {
    if (filter === "all") return orders;
    return orders.filter((o) => o.orderType === filter);
  }, [filter, orders]);

  const handleRefreshOrder = useCallback(
    async (orderId: string) => {
      setRefreshingOrderId(orderId);
      try {
        await fetch("/api/payments/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId }),
        });
        await queryClient.invalidateQueries({ queryKey: ORDERS_QUERY_KEY });
      } finally {
        setRefreshingOrderId(null);
      }
    },
    [queryClient]
  );

  const handleFreeRedownload = useCallback(async (order: OrderHistoryItem) => {
    if (!order.productId) return;
    setFreeDownloadingId(order.orderId);
    try {
      const res = await fetch("/api/checkout/free-download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: order.productId }),
      });
      const parsed = await safeParseJsonResponse<{
        downloadUrl?: string;
        fileName?: string;
      }>(res);
      if (parsed.ok && parsed.data?.downloadUrl) {
        const a = document.createElement("a");
        a.href = parsed.data.downloadUrl;
        a.download = parsed.data.fileName || `${order.productTitle}.zip`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
    } finally {
      setFreeDownloadingId(null);
    }
  }, []);

  return (
    <main className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6">
      {/* Minimal Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-bold tracking-[-0.03em] text-ink-primary">
            Orders
          </h1>
          <p className="text-sm text-ink-secondary">
            Downloads and verified reviews for your purchases
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsFindModalOpen(true)}
            className="h-9 px-4 rounded-full bg-surface-secondary hover:bg-[#EAEAEF] text-ink-primary text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <HugeiconsIcon icon={Search01Icon} size={15} strokeWidth={1.5} />
            <span>Find Order</span>
          </button>

          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            aria-label="Refresh orders"
            title="Refresh"
            className="h-9 w-9 sm:w-auto sm:px-4 rounded-full bg-surface-secondary hover:bg-[#EAEAEF] text-ink-primary text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
          >
            <HugeiconsIcon
              icon={RefreshIcon}
              size={15}
              strokeWidth={1.5}
              className={isFetching ? "animate-spin" : ""}
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* Filter Pills */}
      <div
        role="tablist"
        aria-label="Filter orders"
        className="inline-flex items-center gap-1.5 p-1 rounded-full bg-surface-secondary w-fit"
      >
        {(
          [
            { key: "all", label: "All" },
            { key: "paid", label: "Paid" },
            { key: "free", label: "Free" },
          ] as const
        ).map((tab) => {
          const active = filter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(tab.key)}
              className={`h-8 px-4 rounded-full text-xs font-medium cursor-pointer transition-all ${
                active
                  ? "bg-white text-ink-primary shadow-[0_1px_3px_rgba(0,0,0,0.08)]"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 rounded-3xl bg-surface-secondary animate-pulse"
            />
          ))}
        </div>
      ) : isError ? (
        <div className="rounded-3xl bg-apple-red-soft p-8 text-center flex flex-col items-center gap-3">
          <p className="text-sm font-medium text-apple-red">
            Unable to load orders right now.
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="h-10 px-5 rounded-full bg-apple-blue hover:bg-apple-blue-hover text-white text-sm font-medium cursor-pointer transition-colors"
          >
            Try again
          </button>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="py-20 text-center flex flex-col items-center gap-3">
          <HugeiconsIcon
            icon={ShoppingBag02Icon}
            size={48}
            strokeWidth={1.5}
            className="w-12 h-12 text-[#0071E3]"
          />
          <h2 className="text-lg font-bold tracking-[-0.02em] text-ink-primary mt-1">
            {filter === "all"
              ? "No purchases yet"
              : `No ${filter} orders yet`}
          </h2>
          <p className="text-sm font-medium text-ink-secondary max-w-sm">
            {filter === "all"
              ? "Products you download or purchase will appear right here."
              : "Switch back to All to see your other orders."}
          </p>
          <Link
            href="/discover"
            className="mt-2 h-10 px-6 rounded-full bg-apple-blue hover:bg-apple-blue-hover text-white text-sm font-semibold inline-flex items-center transition-colors"
          >
            Explore products
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {filteredOrders.map((order) => {
            const thumb = getOptimizedImageUrl(order.thumbnailUrl, {
              width: 140,
              height: 140,
              quality: 80,
              resize: "cover",
            });
            const badge = STATUS_LABELS[order.status] ?? {
              label: order.status,
              className: "bg-surface-secondary text-ink-secondary",
            };
            const formattedDate = new Intl.DateTimeFormat("en-IN", {
              dateStyle: "medium",
            }).format(new Date(order.paidAt ?? order.createdAt));

            return (
              <div
                key={`${order.orderId}-${order.saleId ?? order.orderType}`}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5 rounded-3xl bg-surface-elevated border border-black/[0.06]"
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <div className="w-16 h-16 rounded-2xl bg-surface-secondary overflow-hidden shrink-0 flex items-center justify-center text-ink-muted">
                    {thumb ? (
                      <Image
                        src={thumb}
                        alt={order.productTitle}
                        width={64}
                        height={64}
                        unoptimized
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <HugeiconsIcon
                        icon={PackageIcon}
                        size={22}
                        strokeWidth={1.5}
                      />
                    )}
                  </div>

                  <div className="flex flex-col gap-1 min-w-0 flex-1">
                    {order.productId ? (
                      <Link
                        href={`/a/${order.productId}`}
                        className="text-sm sm:text-[15px] font-semibold tracking-[-0.01em] text-ink-primary hover:text-apple-blue truncate transition-colors"
                      >
                        {order.productTitle}
                      </Link>
                    ) : (
                      <p className="text-sm sm:text-[15px] font-semibold tracking-[-0.01em] text-ink-primary truncate">
                        {order.productTitle}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
                      <span className="tabular-nums font-medium text-ink-primary">
                        {order.orderType === "free"
                          ? "Free"
                          : `₹${order.amountPaid.toFixed(2)}`}
                      </span>
                      <span>{formattedDate}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Action Pills */}
                <div className="flex items-center gap-2 shrink-0 justify-end">
                  {(order.status === "pending" ||
                    order.status === "processing") && (
                    <button
                      type="button"
                      onClick={() => handleRefreshOrder(order.orderId)}
                      disabled={refreshingOrderId === order.orderId}
                      className="h-9 px-4 rounded-full bg-surface-secondary hover:bg-[#EAEAEF] text-ink-primary text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
                    >
                      <HugeiconsIcon
                        icon={RefreshIcon}
                        size={14}
                        strokeWidth={1.5}
                        className={
                          refreshingOrderId === order.orderId
                            ? "animate-spin"
                            : ""
                        }
                      />
                      <span>Check status</span>
                    </button>
                  )}

                  {order.canReview && order.productId && (
                    <button
                      type="button"
                      onClick={() => setReviewTarget(order)}
                      className="h-9 px-4 rounded-full bg-surface-secondary hover:bg-[#EAEAEF] text-ink-primary text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <HugeiconsIcon
                        icon={order.review ? Edit02Icon : StarIcon}
                        size={14}
                        strokeWidth={1.5}
                        className={
                          order.review
                            ? "text-ink-primary"
                            : "text-amber-500"
                        }
                      />
                      <span>
                        {order.review
                          ? `Edit Review (${order.review.rating}★)`
                          : "Rate & Review"}
                      </span>
                    </button>
                  )}

                  {order.canDownload &&
                    (order.orderType === "free" ? (
                      <button
                        type="button"
                        onClick={() => void handleFreeRedownload(order)}
                        disabled={freeDownloadingId === order.orderId}
                        className="h-9 px-4 rounded-full bg-apple-blue hover:bg-apple-blue-hover text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors whitespace-nowrap"
                      >
                        <HugeiconsIcon
                          icon={
                            freeDownloadingId === order.orderId
                              ? Loading03Icon
                              : Download01Icon
                          }
                          size={14}
                          strokeWidth={1.5}
                          className={
                            freeDownloadingId === order.orderId
                              ? "animate-spin"
                              : ""
                          }
                        />
                        <span>Download</span>
                      </button>
                    ) : (
                      order.saleId && (
                        <button
                          type="button"
                          onClick={() => {
                            trackButtonClick({
                              label: "orders_open_download",
                              location: "orders_history",
                            });
                            setDownloadTarget({
                              saleId: order.saleId!,
                              orderId: order.orderId,
                              title: order.productTitle,
                            });
                          }}
                          className="h-9 px-4 rounded-full bg-apple-blue hover:bg-apple-blue-hover text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <HugeiconsIcon
                            icon={Download01Icon}
                            size={14}
                            strokeWidth={1.5}
                          />
                          <span>Download</span>
                        </button>
                      )
                    ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {downloadTarget && (
        <DownloadModal
          isOpen={Boolean(downloadTarget)}
          onClose={() => setDownloadTarget(null)}
          saleId={downloadTarget.saleId}
          orderId={downloadTarget.orderId}
          productTitle={downloadTarget.title}
        />
      )}

      {reviewTarget && reviewTarget.productId && (
        <ReviewModal
          isOpen={Boolean(reviewTarget)}
          onClose={() => setReviewTarget(null)}
          productId={reviewTarget.productId}
          productTitle={reviewTarget.productTitle}
          orderId={reviewTarget.orderId}
          existingReview={reviewTarget.review}
          onSaved={() => {
            void queryClient.invalidateQueries({ queryKey: ORDERS_QUERY_KEY });
          }}
        />
      )}

      <FindOrderModal
        isOpen={isFindModalOpen}
        onClose={() => setIsFindModalOpen(false)}
        onRestored={() => {
          void queryClient.invalidateQueries({ queryKey: ORDERS_QUERY_KEY });
        }}
      />
    </main>
  );
}
