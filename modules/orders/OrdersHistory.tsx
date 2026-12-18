"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckmarkCircle02Icon,
  Copy01Icon,
  Download01Icon,
  RefreshIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import DownloadModal from "@/components/Download/DownloadModal";
import { safeParseJsonResponse } from "@/lib/payments/http";
import { getOptimizedImageUrl } from "@/lib/products/images";
import { trackButtonClick } from "@/lib/analytics";
import type { OrderHistoryItem } from "@/app/api/orders/route";

const STATUS_STYLES: Record<string, string> = {
  paid: "bg-emerald-100 text-emerald-800 border-emerald-200",
  pending: "bg-amber-100 text-amber-800 border-amber-200",
  processing: "bg-blue-100 text-blue-800 border-blue-200",
  failed: "bg-red-100 text-red-700 border-red-200",
  expired: "bg-gray-200 text-gray-700 border-gray-300",
  refunded: "bg-purple-100 text-purple-800 border-purple-200",
};

const ORDERS_QUERY_KEY = ["orders", "history"] as const;

async function fetchOrdersHistory(signal?: AbortSignal): Promise<OrderHistoryItem[]> {
  const res = await fetch("/api/orders", { cache: "no-store", signal });
  const parsed = await safeParseJsonResponse<{
    orders?: OrderHistoryItem[];
    error?: string;
  }>(res);
  if (!res.ok || parsed.isNonJson) {
    throw new Error(
      parsed.data?.error ?? "Unable to load orders right now."
    );
  }
  return parsed.data?.orders ?? [];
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

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [refreshingOrderId, setRefreshingOrderId] = useState<string | null>(
    null
  );
  const [downloadTarget, setDownloadTarget] = useState<{
    saleId: string;
    orderId: string;
    title: string;
  } | null>(null);

  const handleCopy = useCallback(async (orderId: string) => {
    try {
      await navigator.clipboard.writeText(orderId);
      trackButtonClick({
        label: "copy_order_id",
        location: "orders_history",
      });
      setCopiedId(orderId);
      window.setTimeout(
        () => setCopiedId((prev) => (prev === orderId ? null : prev)),
        2000
      );
    } catch {
      // Clipboard fallback ignored
    }
  }, []);

  const handleRefreshOrder = useCallback(
    async (orderId: string) => {
      setRefreshingOrderId(orderId);
      try {
        await fetch("/api/payments/zapupi/status", {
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

  return (
    <main className="w-full max-w-4xl mx-auto p-4 sm:p-6 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl sm:text-2xl font-general font-bold tracking-tight text-neutral-900">
            Your Orders
          </h1>
          <p className="text-xs sm:text-sm font-general text-gray-500">
            Verified purchases, real-time UPI status, and file downloads.
          </p>
        </div>

        <button
          type="button"
          onClick={() => refetch()}
          disabled={isFetching}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-general font-medium bg-gray-100 hover:bg-gray-200 text-gray-800 border border-gray-200 cursor-pointer shrink-0 disabled:opacity-60"
        >
          <HugeiconsIcon icon={RefreshIcon} size={14} />
          <span>{isFetching ? "Refreshing..." : "Refresh"}</span>
        </button>
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 rounded-xl bg-gray-100 border border-gray-200 animate-pulse"
            />
          ))}
        </div>
      ) : isError ? (
        <div className="p-6 rounded-xl bg-red-50 border border-red-200 text-center flex flex-col items-center gap-3">
          <p className="text-sm font-general text-red-700">
            Unable to load orders right now. Please try again.
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="px-4 py-2 rounded-lg text-xs font-general font-semibold bg-neutral-900 text-white cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : orders.length === 0 ? (
        <div className="py-16 px-4 text-center border border-dashed border-gray-300 rounded-2xl flex flex-col items-center gap-3">
          <p className="text-sm font-general font-medium text-gray-600">
            No orders found in this browser session.
          </p>
          <p className="text-xs font-general text-gray-400 max-w-md">
            If you completed a purchase on another browser or cleared cookies,
            contact us via the Help page with your Order ID or payment receipt.
          </p>
          <Link
            href="/discover"
            className="px-4 py-2 rounded-xl text-xs font-general font-semibold bg-neutral-900 text-white hover:bg-neutral-800 transition-colors"
          >
            Browse Products
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {orders.map((order) => {
            const thumb = getOptimizedImageUrl(order.thumbnailUrl, {
              width: 120,
              height: 120,
              quality: 75,
              resize: "cover",
            });
            const badgeClass =
              STATUS_STYLES[order.status] ??
              "bg-gray-100 text-gray-700 border-gray-200";
            const formattedDate = new Intl.DateTimeFormat("en-IN", {
              dateStyle: "medium",
              timeStyle: "short",
            }).format(new Date(order.paidAt ?? order.createdAt));

            return (
              <div
                key={`${order.orderId}-${order.saleId ?? "pending"}`}
                className="flex flex-col gap-3 p-4 rounded-2xl border border-gray-200 bg-white shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-14 h-14 rounded-xl bg-gray-100 border border-gray-200 overflow-hidden shrink-0 flex items-center justify-center">
                      {thumb ? (
                        <Image
                          src={thumb}
                          alt={order.productTitle}
                          width={56}
                          height={56}
                          unoptimized
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-[10px] font-general text-gray-400">
                          FILE
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col gap-1 min-w-0 flex-1">
                      {order.productId ? (
                        <Link
                          href={`/a/${order.productId}`}
                          className="text-sm sm:text-base font-general font-semibold tracking-tight text-neutral-900 hover:text-blue-600 truncate"
                        >
                          {order.productTitle}
                        </Link>
                      ) : (
                        <p className="text-sm sm:text-base font-general font-semibold tracking-tight text-neutral-900 truncate">
                          {order.productTitle}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-general text-gray-500">
                        <span className="font-semibold text-neutral-900">
                          ₹{order.amountPaid.toFixed(2)}
                        </span>
                        <span>{formattedDate}</span>
                        <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">
                          {order.provider}
                        </span>
                      </div>
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-general font-semibold capitalize border shrink-0 ${badgeClass}`}
                  >
                    {order.status}
                  </span>
                </div>

                {/* Order ID + Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="text-xs font-general text-gray-500">
                      Order ID:
                    </span>
                    <code className="text-xs font-mono bg-gray-100 px-2 py-1 rounded-md text-neutral-900 break-all">
                      {order.orderId}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(order.orderId)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-general font-medium bg-gray-100 hover:bg-gray-200 text-gray-700 cursor-pointer shrink-0"
                    >
                      <HugeiconsIcon
                        icon={
                          copiedId === order.orderId
                            ? CheckmarkCircle02Icon
                            : Copy01Icon
                        }
                        size={13}
                      />
                      <span>
                        {copiedId === order.orderId ? "Copied" : "Copy"}
                      </span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 ml-auto">
                    {(order.status === "pending" ||
                      order.status === "processing") && (
                      <button
                        type="button"
                        onClick={() => handleRefreshOrder(order.orderId)}
                        disabled={refreshingOrderId === order.orderId}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-general font-semibold border border-gray-300 bg-white hover:bg-gray-50 text-gray-800 cursor-pointer shrink-0 disabled:opacity-60"
                      >
                        <HugeiconsIcon icon={RefreshIcon} size={13} />
                        <span>
                          {refreshingOrderId === order.orderId
                            ? "Checking..."
                            : "Verify Status"}
                        </span>
                      </button>
                    )}

                    {order.canDownload && order.saleId && (
                      <button
                        type="button"
                        onClick={() =>
                          setDownloadTarget({
                            saleId: order.saleId!,
                            orderId: order.orderId,
                            title: order.productTitle,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-general font-semibold bg-blue-500 hover:bg-blue-600 text-white cursor-pointer shrink-0"
                      >
                        <HugeiconsIcon icon={Download01Icon} size={14} />
                        <span>Download</span>
                      </button>
                    )}
                  </div>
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
    </main>
  );
}
