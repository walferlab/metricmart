import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/SupabaseAdmin";
import { createClient as createServerClient } from "@/utils/SupabaseServer";
import {
  checkRateLimit,
  getClientIpHash,
  isSameOriginRequest,
  sanitizePlainText,
} from "@/lib/security/requestGuard";
import {
  getCallerVerifiedOrders,
  getOwnReviewForOrder,
  isMissingRelationError,
  type OwnReviewRecord,
} from "@/lib/reviews/verifiedOrders";

const PRODUCT_ID_RE = /^[A-Za-z0-9_-]{3,64}$/;
const ORDER_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const REVIEW_WRITE_WINDOW_MS = 60 * 60_000;
const REVIEW_WRITE_MAX_PER_HOUR = 12;

// STRICT PRIVACY CONTRACT:
// Public review items NEVER contain order_id, sale_id, name, email, phone, UPI, or IP.
export interface PublicProductReview {
  id: string;
  rating: number;
  title: string | null;
  comment: string;
  reviewer_display: "Verified Buyer";
  created_at: string;
  updated_at: string;
}

function emptyBreakdown() {
  return { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } as Record<number, number>;
}

function toPublicReview(row: Record<string, unknown>): PublicProductReview {
  return {
    id: String(row.id),
    rating: Number(row.rating),
    title:
      typeof row.title === "string" && row.title.trim()
        ? row.title.trim()
        : null,
    comment: String(row.comment),
    reviewer_display: "Verified Buyer",
    created_at: String(row.created_at),
    updated_at: String(row.updated_at ?? row.created_at),
  };
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const productId = searchParams.get("productId")?.trim() || "";

  if (!PRODUCT_ID_RE.test(productId)) {
    return NextResponse.json(
      { error: "Invalid product identifier." },
      { status: 400 }
    );
  }

  try {
    const admin = createAdminClient();
    const serverSupabase = await createServerClient();
    const {
      data: { user },
    } = await serverSupabase.auth.getUser();

    // Read anonymized public review fields ONLY
    const { data, error } = await admin
      .from("public_product_reviews")
      .select("id, rating, title, comment, reviewer_display, created_at, updated_at")
      .eq("product_id", productId)
      .order("created_at", { ascending: false })
      .limit(100);

    let rows: Array<Record<string, unknown>> = [];
    let available = true;

    if (error) {
      // Fallback to strict non-PII projection on base table if view not created yet
      if (isMissingRelationError(error, "public_product_reviews")) {
        const fallback = await admin
          .from("product_reviews")
          .select("id, rating, title, comment, created_at, updated_at")
          .eq("product_id", productId)
          .order("created_at", { ascending: false })
          .limit(100);

        if (fallback.error) {
          if (isMissingRelationError(fallback.error, "product_reviews")) {
            available = false;
          } else {
            return NextResponse.json(
              { error: "Unable to load reviews right now." },
              { status: 500 }
            );
          }
        } else {
          rows = (fallback.data ?? []) as unknown as Array<Record<string, unknown>>;
        }
      } else {
        return NextResponse.json(
          { error: "Unable to load reviews right now." },
          { status: 500 }
        );
      }
    } else {
      rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
    }

    const reviews: PublicProductReview[] = rows.map(toPublicReview);
    const breakdown = emptyBreakdown();
    let total = 0;

    for (const r of reviews) {
      if (r.rating >= 1 && r.rating <= 5) {
        breakdown[r.rating] = (breakdown[r.rating] ?? 0) + 1;
        total += r.rating;
      }
    }

    const reviewCount = reviews.length;
    const averageRating =
      reviewCount > 0 ? Math.round((total / reviewCount) * 10) / 10 : null;

    // Check whether THIS caller holds a verified completed order for this product
    let canReview = false;
    let myReview: OwnReviewRecord | null = null;
    if (available) {
      const verifiedOrders = await getCallerVerifiedOrders(
        admin,
        user?.id ?? null,
        productId
      );
      if (verifiedOrders.length > 0) {
        canReview = true;
        myReview = await getOwnReviewForOrder(
          admin,
          verifiedOrders[0].orderId,
          productId
        );
      }
    }

    return NextResponse.json(
      {
        reviews,
        averageRating,
        reviewCount,
        breakdown,
        available,
        canReview,
        myReview,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to load reviews right now." },
      { status: 500 }
    );
  }
}

async function parseAndValidateWrite(req: Request): Promise<
  | {
      ok: true;
      productId: string;
      requestedOrderId: string | null;
      rating: number;
      title: string | null;
      comment: string;
    }
  | { ok: false; response: NextResponse }
> {
  if (!isSameOriginRequest(req)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Request blocked for security reasons." },
        { status: 403 }
      ),
    };
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object") {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Invalid review request." },
          { status: 400 }
        ),
      };
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Invalid review request." },
        { status: 400 }
      ),
    };
  }

  const productId =
    typeof body.productId === "string" ? body.productId.trim() : "";
  const rawOrderId =
    typeof body.orderId === "string" && body.orderId.trim()
      ? body.orderId.trim()
      : null;
  const rating = Number(body.rating);
  const titleClean = sanitizePlainText(body.title, 80).replace(/\s+/g, " ");
  const comment = sanitizePlainText(body.comment, 800);

  if (!PRODUCT_ID_RE.test(productId)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Invalid product." },
        { status: 400 }
      ),
    };
  }

  if (rawOrderId && !ORDER_ID_RE.test(rawOrderId)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Invalid order reference." },
        { status: 400 }
      ),
    };
  }

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Please select a rating between 1 and 5 stars." },
        { status: 400 }
      ),
    };
  }

  if (comment.length < 10) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Please write at least 10 characters in your review." },
        { status: 400 }
      ),
    };
  }

  const ipHash = getClientIpHash(req);
  const limit = checkRateLimit(
    `review_write:${ipHash}`,
    REVIEW_WRITE_MAX_PER_HOUR,
    REVIEW_WRITE_WINDOW_MS
  );
  if (!limit.allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Too many review updates. Please try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfterSec) },
        }
      ),
    };
  }

  return {
    ok: true,
    productId,
    requestedOrderId: rawOrderId,
    rating,
    title: titleClean || null,
    comment,
  };
}

export async function POST(req: Request) {
  const parsed = await parseAndValidateWrite(req);
  if (!parsed.ok) return parsed.response;

  try {
    const admin = createAdminClient();
    const serverSupabase = await createServerClient();
    const {
      data: { user },
    } = await serverSupabase.auth.getUser();

    // STRICT PURCHASE/CLAIM GATE: verify caller actually owns a completed order for this product.
    const verifiedOrders = await getCallerVerifiedOrders(
      admin,
      user?.id ?? null,
      parsed.productId
    );

    const matchedOrder = parsed.requestedOrderId
      ? verifiedOrders.find((o) => o.orderId === parsed.requestedOrderId)
      : verifiedOrders[0];

    if (!matchedOrder) {
      return NextResponse.json(
        {
          error:
            "Only verified buyers who completed this order can submit a review.",
        },
        { status: 403 }
      );
    }

    const { data: inserted, error: insertError } = await admin
      .from("product_reviews")
      .insert({
        product_id: parsed.productId,
        order_id: matchedOrder.orderId,
        rating: parsed.rating,
        title: parsed.title,
        comment: parsed.comment,
        reviewer_display: "Verified Buyer",
      })
      .select("id, rating, title, comment, reviewer_display, created_at, updated_at")
      .single();

    if (insertError) {
      if (isMissingRelationError(insertError, "product_reviews")) {
        return NextResponse.json(
          { error: "Reviews are being enabled right now. Please try again soon." },
          { status: 503 }
        );
      }
      if (insertError.code === "23505") {
        return NextResponse.json(
          { error: "You have already reviewed this order. Use Edit Review to update it." },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: "Could not save your review right now." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { review: toPublicReview(inserted as unknown as Record<string, unknown>) },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Could not save your review right now." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const parsed = await parseAndValidateWrite(req);
  if (!parsed.ok) return parsed.response;

  try {
    const admin = createAdminClient();
    const serverSupabase = await createServerClient();
    const {
      data: { user },
    } = await serverSupabase.auth.getUser();

    const verifiedOrders = await getCallerVerifiedOrders(
      admin,
      user?.id ?? null,
      parsed.productId
    );

    const matchedOrder = parsed.requestedOrderId
      ? verifiedOrders.find((o) => o.orderId === parsed.requestedOrderId)
      : verifiedOrders[0];

    if (!matchedOrder) {
      return NextResponse.json(
        { error: "You do not have permission to edit this review." },
        { status: 403 }
      );
    }

    const { data: updated, error: updateError } = await admin
      .from("product_reviews")
      .update({
        rating: parsed.rating,
        title: parsed.title,
        comment: parsed.comment,
        reviewer_display: "Verified Buyer",
        updated_at: new Date().toISOString(),
      })
      .eq("order_id", matchedOrder.orderId)
      .eq("product_id", parsed.productId)
      .select("id, rating, title, comment, reviewer_display, created_at, updated_at")
      .maybeSingle();

    if (updateError) {
      if (isMissingRelationError(updateError, "product_reviews")) {
        return NextResponse.json(
          { error: "Reviews are being enabled right now. Please try again soon." },
          { status: 503 }
        );
      }
      return NextResponse.json(
        { error: "Could not update your review right now." },
        { status: 500 }
      );
    }

    if (!updated) {
      return NextResponse.json(
        { error: "No existing review found for this order." },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { review: toPublicReview(updated as unknown as Record<string, unknown>) },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      { error: "Could not update your review right now." },
      { status: 500 }
    );
  }
}
