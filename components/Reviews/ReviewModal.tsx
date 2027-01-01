"use client";

import { useEffect, useState } from "react";
import {
  Cancel01Icon,
  CheckmarkBadge01Icon,
  Loading03Icon,
  StarIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { safeParseJsonResponse } from "@/lib/payments/http";

export interface ExistingReviewData {
  id: string;
  rating: number;
  title: string | null;
  comment: string;
}

interface ReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  productId: string;
  productTitle: string;
  orderId?: string | null;
  existingReview?: ExistingReviewData | null;
  onSaved: (review: {
    id: string;
    rating: number;
    title: string | null;
    comment: string;
    reviewer_display: "Verified Buyer";
    created_at: string;
    updated_at: string;
  }) => void;
}

export default function ReviewModal(props: ReviewModalProps) {
  if (!props.isOpen) return null;
  return (
    <ReviewModalInner
      key={`${props.productId}-${props.orderId ?? "active"}-${props.existingReview?.id ?? "new"}`}
      {...props}
    />
  );
}

function ReviewModalInner({
  onClose,
  productId,
  productTitle,
  orderId,
  existingReview,
  onSaved,
}: ReviewModalProps) {
  const isEditing = Boolean(existingReview);
  const [rating, setRating] = useState(existingReview?.rating ?? 0);
  const [hoverRating, setHoverRating] = useState(0);
  const [title, setTitle] = useState(existingReview?.title ?? "");
  const [comment, setComment] = useState(existingReview?.comment ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) onClose();
    };
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose, submitting]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (rating < 1 || rating > 5) {
      setError("Please select a star rating.");
      return;
    }
    if (comment.trim().length < 10) {
      setError("Please write at least 10 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/reviews", {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          ...(orderId ? { orderId } : {}),
          rating,
          title: title.trim() || undefined,
          comment: comment.trim(),
        }),
      });
      const parsed = await safeParseJsonResponse<{
        review?: {
          id: string;
          rating: number;
          title: string | null;
          comment: string;
          reviewer_display: "Verified Buyer";
          created_at: string;
          updated_at: string;
        };
        error?: string;
      }>(res);

      if (!parsed.ok || parsed.isNonJson || !parsed.data?.review) {
        setError(
          parsed.data?.error ?? "Could not save your review right now."
        );
        return;
      }

      onSaved(parsed.data.review);
      onClose();
    } catch {
      setError("Network error while saving your review. Please try again.");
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
        aria-labelledby="review-modal-title"
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-black/[0.08] shadow-[0_24px_60px_rgba(0,0,0,0.14)] overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 px-6 pt-6 pb-4 border-b border-black/[0.06]">
          <div className="min-w-0">
            <h2
              id="review-modal-title"
              className="text-lg font-semibold tracking-[-0.02em] text-ink-primary"
            >
              {isEditing ? "Edit Review" : "Rate & Review"}
            </h2>
            <p className="text-xs text-ink-secondary truncate mt-0.5">
              {productTitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full bg-surface-secondary hover:bg-[#EAEAEF] inline-flex items-center justify-center text-ink-primary cursor-pointer shrink-0 transition-colors"
          >
            <HugeiconsIcon icon={Cancel01Icon} size={16} strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-ink-secondary">
              Your rating
            </span>
            <div
              className="flex items-center gap-1"
              role="radiogroup"
              aria-label="Star rating"
            >
              {[1, 2, 3, 4, 5].map((value) => {
                const active = value <= (hoverRating || rating);
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={rating === value}
                    aria-label={`${value} ${value === 1 ? "star" : "stars"}`}
                    onMouseEnter={() => setHoverRating(value)}
                    onMouseLeave={() => setHoverRating(0)}
                    onClick={() => setRating(value)}
                    className="p-1.5 rounded-full cursor-pointer transition-transform hover:scale-105"
                  >
                    <HugeiconsIcon
                      icon={StarIcon}
                      size={26}
                      strokeWidth={1.5}
                      className={
                        active
                          ? "text-amber-500 fill-amber-500"
                          : "text-black/15"
                      }
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-secondary">
            Headline (optional)
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
              placeholder="Summarize your experience"
              className="h-10 px-4 rounded-xl bg-surface-secondary border border-black/10 focus:bg-white focus:border-[#0071E3] text-sm text-ink-primary placeholder:text-ink-muted outline-none ring-0 shadow-none transition-colors"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-secondary">
            Review
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={800}
              rows={4}
              required
              placeholder="What did you find most useful about this product?"
              className="p-3.5 rounded-2xl bg-surface-secondary border border-black/10 focus:bg-white focus:border-[#0071E3] text-sm text-ink-primary placeholder:text-ink-muted outline-none ring-0 shadow-none resize-y transition-colors"
            />
          </label>

          <div className="flex items-start gap-2 rounded-xl bg-surface-secondary px-3.5 py-2.5 text-xs text-ink-secondary">
            <HugeiconsIcon
              icon={CheckmarkBadge01Icon}
              size={15}
              strokeWidth={1.5}
              className="text-apple-blue shrink-0 mt-0.5"
            />
            <span>
              Posted anonymously as Verified Buyer — your personal details are never shown.
            </span>
          </div>

          {error && (
            <p
              role="alert"
              className="text-xs font-medium text-apple-red bg-apple-red-soft rounded-xl px-3.5 py-2.5"
            >
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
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
              <span>
                {submitting
                  ? "Saving..."
                  : isEditing
                    ? "Save changes"
                    : "Submit review"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
