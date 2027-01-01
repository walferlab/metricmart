"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckmarkBadge01Icon,
  Edit02Icon,
  StarIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import ReviewModal from "@/components/Reviews/ReviewModal";
import type { PublicProductReview } from "@/app/api/reviews/route";
import { safeParseJsonResponse } from "@/lib/payments/http";

interface ReviewsApiResponse {
  reviews?: PublicProductReview[];
  averageRating?: number | null;
  reviewCount?: number;
  breakdown?: Record<number, number>;
  available?: boolean;
  canReview?: boolean;
  myReview?: {
    id: string;
    rating: number;
    title: string | null;
    comment: string;
    updated_at: string;
  } | null;
  error?: string;
}

function formatRelativeDate(iso: string): string {
  try {
    const date = new Date(iso);
    const diffMs = Date.now() - date.getTime();
    const diffDays = Math.floor(diffMs / 86_400_000);
    if (diffDays <= 0) return "Today";
    if (diffDays === 1) return "Yesterday";
    if (diffDays < 30) return `${diffDays} days ago`;
    if (diffDays < 365) {
      const months = Math.floor(diffDays / 30);
      return `${months} ${months === 1 ? "month" : "months"} ago`;
    }
    return new Intl.DateTimeFormat("en-IN", {
      month: "short",
      year: "numeric",
    }).format(date);
  } catch {
    return "";
  }
}

function StarRow({ rating, size = 14 }: { rating: number; size?: number }) {
  const rounded = Math.round(rating);
  return (
    <span
      className="inline-flex items-center gap-0.5 shrink-0"
      aria-label={`${rating} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((value) => (
        <HugeiconsIcon
          key={value}
          icon={StarIcon}
          size={size}
          strokeWidth={1.5}
          className={
            value <= rounded
              ? "text-amber-500 fill-amber-500"
              : "text-black/15"
          }
        />
      ))}
    </span>
  );
}

export default function ProductReviews({
  productId,
  productTitle,
}: {
  productId: string;
  productTitle: string;
}) {
  const [reviews, setReviews] = useState<PublicProductReview[]>([]);
  const [averageRating, setAverageRating] = useState<number | null>(null);
  const [reviewCount, setReviewCount] = useState(0);
  const [breakdown, setBreakdown] = useState<Record<number, number>>({
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  });
  const [available, setAvailable] = useState(true);
  const [canReview, setCanReview] = useState(false);
  const [myReview, setMyReview] = useState<ReviewsApiResponse["myReview"]>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    fetch(`/api/reviews?productId=${encodeURIComponent(productId)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((res) => safeParseJsonResponse<ReviewsApiResponse>(res))
      .then((parsed) => {
        if (!parsed.ok || parsed.isNonJson || !parsed.data) {
          setLoadError(
            parsed.data?.error ?? "Unable to load reviews right now."
          );
          return;
        }
        setLoadError(null);
        setReviews(parsed.data.reviews ?? []);
        setAverageRating(parsed.data.averageRating ?? null);
        setReviewCount(parsed.data.reviewCount ?? 0);
        setBreakdown(
          parsed.data.breakdown ?? { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
        );
        setAvailable(parsed.data.available !== false);
        setCanReview(Boolean(parsed.data.canReview));
        setMyReview(parsed.data.myReview ?? null);
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") return;
        setLoadError("Unable to load reviews right now.");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [productId, reloadNonce]);

  const handleRetry = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    setReloadNonce((n) => n + 1);
  }, []);

  if (loading) {
    return (
      <section
        id="reviews"
        aria-label="Ratings and reviews"
        className="w-full max-w-5xl border-t border-black/[0.08] pt-12 flex flex-col gap-6 scroll-mt-24"
      >
        <div className="h-7 w-48 rounded-full bg-surface-secondary animate-pulse" />
        <div className="h-28 w-full rounded-3xl bg-surface-secondary animate-pulse" />
      </section>
    );
  }

  return (
    <section
      id="reviews"
      aria-label="Ratings and reviews"
      className="w-full max-w-5xl border-t border-black/[0.08] pt-12 flex flex-col gap-6 scroll-mt-24"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-bold tracking-tight text-[#1D1D1F]">
          Ratings &amp; Reviews
        </h2>

        {available && canReview ? (
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="h-10 px-5 rounded-full bg-ink-primary hover:bg-[#333336] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors shrink-0"
          >
            <HugeiconsIcon
              icon={myReview ? Edit02Icon : StarIcon}
              size={15}
              strokeWidth={1.6}
            />
            <span>{myReview ? "Edit Review" : "Write a Review"}</span>
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6E6E73]">
            <HugeiconsIcon
              icon={CheckmarkBadge01Icon}
              size={15}
              strokeWidth={1.6}
              className="text-[#0071E3] shrink-0"
            />
            Verified Buyers Only
          </span>
        )}
      </div>

      {loadError && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-surface-secondary px-5 py-3.5 text-sm text-ink-secondary">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={handleRetry}
            className="h-8 px-4 rounded-full bg-white border border-black/[0.08] text-xs font-medium text-ink-primary hover:bg-[#EFEFF2] cursor-pointer transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      {reviewCount === 0 ? (
        <div className="py-10 flex flex-col items-start gap-2.5">
          <div className="inline-flex items-center gap-1" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((n) => (
              <HugeiconsIcon
                key={n}
                icon={StarIcon}
                size={16}
                strokeWidth={1.6}
                className="w-4 h-4 text-[#D2D2D7]"
              />
            ))}
          </div>
          <p className="text-base font-semibold text-[#1D1D1F] mt-0.5">
            No reviews yet
          </p>
          <p className="text-sm font-medium text-[#6E6E73] max-w-md leading-relaxed">
            Reviews appear here once{" "}
            <span className="text-[#1D1D1F] font-semibold">verified buyers</span>{" "}
            share feedback on this product.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,260px)_minmax(0,1fr)] gap-6 items-start">
          {/* Score & Breakdown */}
          <div className="rounded-3xl bg-surface-secondary p-6 flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <div className="flex items-baseline gap-1.5">
                <span className="text-4xl font-semibold tracking-[-0.03em] text-ink-primary tabular-nums">
                  {averageRating !== null ? averageRating.toFixed(1) : "0.0"}
                </span>
                <span className="text-sm text-ink-secondary tabular-nums">
                  / 5
                </span>
              </div>
              <div className="flex items-center gap-2 pt-0.5">
                <StarRow rating={averageRating ?? 0} size={14} />
                <span className="text-xs text-ink-secondary tabular-nums">
                  {reviewCount} {reviewCount === 1 ? "review" : "reviews"}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {[5, 4, 3, 2, 1].map((star) => {
                const count = breakdown[star] ?? 0;
                const pct =
                  reviewCount > 0 ? Math.round((count / reviewCount) * 100) : 0;
                return (
                  <div
                    key={star}
                    className="flex items-center gap-2.5 text-xs text-ink-secondary"
                  >
                    <span className="w-3 tabular-nums text-ink-primary font-medium">
                      {star}
                    </span>
                    <div className="flex-1 h-1.5 rounded-full bg-black/[0.08] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-ink-primary"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-6 text-right tabular-nums text-ink-muted">
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Anonymized Verified Buyer Cards */}
          <div className="flex flex-col gap-3">
            {reviews.map((review) => (
              <article
                key={review.id}
                className="rounded-2xl bg-surface-elevated border border-black/[0.06] p-5 flex flex-col gap-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <StarRow rating={review.rating} size={13} />
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-surface-secondary text-xs font-medium text-ink-secondary">
                      <HugeiconsIcon
                        icon={CheckmarkBadge01Icon}
                        size={13}
                        strokeWidth={1.5}
                        className="text-apple-blue"
                      />
                      Verified Buyer
                    </span>
                  </div>

                  <span className="text-xs text-ink-muted">
                    {formatRelativeDate(review.updated_at || review.created_at)}
                  </span>
                </div>

                {review.title && (
                  <h3 className="text-sm font-semibold text-ink-primary">
                    {review.title}
                  </h3>
                )}

                <p className="text-sm leading-relaxed text-ink-body whitespace-pre-line break-words">
                  {review.comment}
                </p>
              </article>
            ))}
          </div>
        </div>
      )}

      <ReviewModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        productId={productId}
        productTitle={productTitle}
        existingReview={myReview}
        onSaved={() => {
          setReloadNonce((n) => n + 1);
        }}
      />
    </section>
  );
}
