"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowLeft01Icon,
  CheckmarkCircle02Icon,
  Download01Icon,
  Edit02Icon,
  File01Icon,
  Loading03Icon,
  PackageIcon,
  StarIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import ReviewModal from "@/components/Reviews/ReviewModal";
import { safeParseJsonResponse } from "@/lib/payments/http";
import { getOptimizedImageUrl } from "@/lib/products/images";
import type { OrderConfirmationDetail } from "@/app/api/orders/[orderId]/route";

export default function OrderDownloadView({ orderId }: { orderId: string }) {
  const [order, setOrder] = useState<OrderConfirmationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((res) =>
        safeParseJsonResponse<{
          order?: OrderConfirmationDetail;
          error?: string;
        }>(res)
      )
      .then((parsed) => {
        if (!parsed.ok || parsed.isNonJson || !parsed.data?.order) {
          setError(parsed.data?.error ?? "Unable to load your order.");
          return;
        }
        setOrder(parsed.data.order);
        setError(null);
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") return;
        setError("Unable to load your order right now.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [orderId, reloadNonce]);

  const handleDownload = useCallback(async () => {
    if (!order) return;
    setDownloading(true);
    setDownloadError(null);
    try {
      let url: string | undefined;
      let fileName: string | undefined;

      if (order.orderType === "free") {
        const res = await fetch("/api/checkout/free-download", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ productId: order.productId }),
        });
        const parsed = await safeParseJsonResponse<{
          downloadUrl?: string;
          fileName?: string;
          error?: string;
        }>(res);
        if (!parsed.ok || !parsed.data?.downloadUrl) {
          setDownloadError(
            parsed.data?.error ?? "Unable to prepare your download."
          );
          return;
        }
        url = parsed.data.downloadUrl;
        fileName = parsed.data.fileName;
      } else if (order.saleId) {
        const res = await fetch(
          `/api/checkout/download?saleId=${encodeURIComponent(order.saleId)}`
        );
        const parsed = await safeParseJsonResponse<{
          downloadUrl?: string;
          fileName?: string;
          error?: string;
        }>(res);
        if (!parsed.ok || !parsed.data?.downloadUrl) {
          setDownloadError(
            parsed.data?.error ?? "Unable to prepare your download."
          );
          return;
        }
        url = parsed.data.downloadUrl;
        fileName = parsed.data.fileName;
      }

      if (url) {
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName || order.fileName || `${order.productTitle}.zip`;
        a.rel = "noopener noreferrer";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setDownloaded(true);
        window.setTimeout(() => setDownloaded(false), 3500);
      }
    } catch {
      setDownloadError("Network error while preparing your download.");
    } finally {
      setDownloading(false);
    }
  }, [order]);

  if (loading) {
    return (
      <main className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-12 flex flex-col items-center gap-5">
        <div className="h-8 w-64 rounded-full bg-surface-secondary animate-pulse" />
        <div className="h-44 w-full rounded-3xl bg-surface-secondary animate-pulse" />
        <div className="h-14 w-64 rounded-full bg-surface-secondary animate-pulse" />
      </main>
    );
  }

  if (error || !order) {
    return (
      <main className="w-full max-w-xl mx-auto px-4 sm:px-6 py-20 text-center flex flex-col items-center gap-4">
        <h1 className="text-2xl font-semibold tracking-[-0.03em] text-ink-primary">
          Order unavailable
        </h1>
        <p className="text-sm text-ink-secondary">
          {error ?? "This order could not be found on your current browser."}
        </p>
        <Link
          href="/orders"
          className="mt-2 h-11 px-6 rounded-full bg-apple-blue hover:bg-apple-blue-hover text-white text-sm font-medium inline-flex items-center transition-colors"
        >
          View All Orders
        </Link>
      </main>
    );
  }

  const thumb = getOptimizedImageUrl(order.thumbnailUrl, {
    width: 240,
    height: 240,
    quality: 85,
    resize: "cover",
  });

  return (
    <main className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12 flex flex-col gap-8">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/orders"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-secondary hover:text-ink-primary transition-colors rounded-full"
        >
          <HugeiconsIcon icon={ArrowLeft01Icon} size={16} strokeWidth={1.5} />
          <span>View All Orders</span>
        </Link>
      </div>

      {/* Confirmation Header */}
      <div className="flex flex-col items-center text-center gap-3">
        <HugeiconsIcon
          icon={CheckmarkCircle02Icon}
          size={44}
          strokeWidth={1.6}
          className="w-11 h-11 text-apple-green"
        />
        <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.03em] text-ink-primary">
          Order Confirmed — Ready to Download
        </h1>
        <p className="text-sm font-medium text-ink-secondary">
          {order.orderType === "free"
            ? "Added to your Orders library at no cost."
            : `Payment of ₹${order.amountPaid.toFixed(2)} confirmed.`}
        </p>
      </div>

      {/* Product Summary Strip */}
      <div className="flex items-center gap-4 py-6 border-y border-black/[0.08]">
        <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-surface-secondary overflow-hidden shrink-0 flex items-center justify-center text-ink-muted">
          {thumb ? (
            <Image
              src={thumb}
              alt={order.productTitle}
              width={96}
              height={96}
              unoptimized
              className="w-full h-full object-cover"
            />
          ) : (
            <HugeiconsIcon icon={PackageIcon} size={28} strokeWidth={1.5} />
          )}
        </div>

        <div className="flex flex-col gap-1.5 min-w-0 flex-1">
          <Link
            href={`/a/${order.productId}`}
            className="text-base sm:text-lg font-semibold tracking-[-0.02em] text-ink-primary hover:text-apple-blue transition-colors line-clamp-2"
          >
            {order.productTitle}
          </Link>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
            {order.fileType && (
              <span className="inline-flex items-center gap-1">
                <HugeiconsIcon icon={File01Icon} size={13} strokeWidth={1.5} />
                {order.fileType}
                {order.fileSize ? ` (${order.fileSize})` : ""}
              </span>
            )}
            <span className="tabular-nums">
              {order.orderType === "free" ? "Free" : `₹${order.amountPaid.toFixed(2)}`}
            </span>
            <span className="text-ink-muted tabular-nums">{order.orderId}</span>
          </div>
        </div>
      </div>

      {/* Primary Download & Secondary Actions */}
      <div className="flex flex-col items-center gap-4">
        {order.canDownload && (
          <button
            type="button"
            onClick={() => void handleDownload()}
            disabled={downloading}
            className="w-full sm:w-auto px-8 py-4 text-base font-medium rounded-full bg-apple-blue hover:bg-apple-blue-hover text-white transition-colors cursor-pointer inline-flex items-center justify-center gap-2.5 disabled:opacity-65"
          >
            {downloading ? (
              <>
                <HugeiconsIcon
                  icon={Loading03Icon}
                  size={20}
                  strokeWidth={1.5}
                  className="animate-spin"
                />
                <span>Preparing File...</span>
              </>
            ) : downloaded ? (
              <>
                <HugeiconsIcon
                  icon={CheckmarkCircle02Icon}
                  size={20}
                  strokeWidth={1.5}
                />
                <span>Download Started</span>
              </>
            ) : (
              <>
                <HugeiconsIcon
                  icon={Download01Icon}
                  size={20}
                  strokeWidth={1.5}
                />
                <span>Download File</span>
              </>
            )}
          </button>
        )}

        {downloadError && (
          <p
            role="alert"
            className="text-xs font-medium text-apple-red bg-apple-red-soft rounded-full px-4 py-2"
          >
            {downloadError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          {order.canReview && (
            <button
              type="button"
              onClick={() => setIsReviewOpen(true)}
              className="h-11 px-6 rounded-full bg-surface-secondary hover:bg-[#EAEAEF] text-ink-primary text-sm font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <HugeiconsIcon
                icon={order.review ? Edit02Icon : StarIcon}
                size={16}
                strokeWidth={1.5}
                className={order.review ? "text-ink-primary" : "text-amber-500"}
              />
              <span>
                {order.review
                  ? `Edit Review (${order.review.rating}★)`
                  : "Rate & Review"}
              </span>
            </button>
          )}

          <Link
            href="/orders"
            className="h-11 px-6 rounded-full border border-black/[0.1] hover:bg-surface-secondary text-ink-primary text-sm font-medium inline-flex items-center transition-colors"
          >
            View All Orders
          </Link>
        </div>
      </div>

      <ReviewModal
        isOpen={isReviewOpen}
        onClose={() => setIsReviewOpen(false)}
        productId={order.productId}
        productTitle={order.productTitle}
        orderId={order.orderId}
        existingReview={order.review}
        onSaved={() => {
          setReloadNonce((n) => n + 1);
        }}
      />
    </main>
  );
}
