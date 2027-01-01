import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/SupabaseAdmin";
import { createClient as createServerClient } from "@/utils/SupabaseServer";
import { verifyCheckoutTokenHash } from "@/lib/payments/cashfree";
import { getPrivateAssetMetadata } from "@/lib/storage/supabaseStorage";
import { getOwnReviewForOrder } from "@/lib/reviews/verifiedOrders";

const ORDER_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

export interface OrderConfirmationDetail {
  orderId: string;
  saleId: string | null;
  productId: string;
  productTitle: string;
  thumbnailUrl: string | null;
  orderType: "paid" | "free";
  amountPaid: number;
  status: string;
  createdAt: string;
  fileType: string | null;
  fileSize: string | null;
  fileName: string | null;
  canDownload: boolean;
  canReview: boolean;
  review: {
    id: string;
    rating: number;
    title: string | null;
    comment: string;
  } | null;
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  const { orderId: rawOrderId } = await context.params;
  const orderId = rawOrderId?.trim() || "";

  if (!ORDER_ID_RE.test(orderId)) {
    return NextResponse.json({ error: "Invalid order ID." }, { status: 400 });
  }

  try {
    const cookieStore = await cookies();
    const admin = createAdminClient();
    const serverSupabase = await createServerClient();
    const {
      data: { user },
    } = await serverSupabase.auth.getUser();

    // 1. Check completed free order first
    const freeCookie = cookieStore.get(`mm_free_order_${orderId}`)?.value;
    if (orderId.startsWith("MMF") || freeCookie) {
      const { data: freeRow } = await admin
        .from("free_orders")
        .select(
          "id, product_id, claim_token_hash, created_at, products(id, title, asset_url, image_urls)"
        )
        .eq("id", orderId)
        .maybeSingle();

      if (freeRow) {
        if (!verifyCheckoutTokenHash(freeCookie, freeRow.claim_token_hash)) {
          return NextResponse.json(
            { error: "You do not have access to this order." },
            { status: 403 }
          );
        }

        const prodObj = Array.isArray(freeRow.products)
          ? freeRow.products[0]
          : freeRow.products;
        const prod = (prodObj ?? null) as {
          id?: string;
          title?: string;
          asset_url?: string | null;
          image_urls?: unknown;
        } | null;

        let fileMeta: { fileType: string; fileSize: string; fileName: string } | null = null;
        if (prod?.asset_url) {
          try {
            const m = await getPrivateAssetMetadata(
              admin,
              prod.asset_url,
              prod.title ?? "download"
            );
            fileMeta = {
              fileType: m.fileType,
              fileSize: m.fileSize,
              fileName: m.fileName,
            };
          } catch {
            fileMeta = null;
          }
        }

        const review = await getOwnReviewForOrder(
          admin,
          String(freeRow.id),
          String(freeRow.product_id)
        );

        const thumb =
          Array.isArray(prod?.image_urls) && typeof prod.image_urls[0] === "string"
            ? prod.image_urls[0]
            : null;

        return NextResponse.json(
          {
            order: {
              orderId: String(freeRow.id),
              saleId: null,
              productId: String(freeRow.product_id),
              productTitle: prod?.title ?? "Digital Product",
              thumbnailUrl: thumb,
              orderType: "free",
              amountPaid: 0,
              status: "completed",
              createdAt: String(freeRow.created_at),
              fileType: fileMeta?.fileType ?? null,
              fileSize: fileMeta?.fileSize ?? null,
              fileName: fileMeta?.fileName ?? null,
              canDownload: Boolean(prod?.asset_url),
              canReview: true,
              review: review
                ? {
                    id: review.id,
                    rating: review.rating,
                    title: review.title,
                    comment: review.comment,
                  }
                : null,
            } satisfies OrderConfirmationDetail,
          },
          { headers: { "Cache-Control": "no-store" } }
        );
      }
    }

    // 2. Check paid order in payment_transactions
    const { data: tx } = await admin
      .from("payment_transactions")
      .select(
        "order_id, sale_id, product_id, buyer_user_id, checkout_token_hash, verified_amount, expected_amount, status, created_at, completed_at, products(id, title, asset_url, image_urls)"
      )
      .eq("order_id", orderId)
      .maybeSingle();

    if (!tx) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const orderCookie =
      cookieStore.get(`mm_cf_order_${orderId}`)?.value ||
      cookieStore.get(`mm_zap_order_${orderId}`)?.value;
    const isAuthOwner = Boolean(
      tx.buyer_user_id && user?.id && tx.buyer_user_id === user.id
    );
    const isCookieOwner = verifyCheckoutTokenHash(
      orderCookie,
      tx.checkout_token_hash
    );

    if (!isAuthOwner && !isCookieOwner) {
      return NextResponse.json(
        { error: "You do not have access to this order." },
        { status: 403 }
      );
    }

    const prodObj = Array.isArray(tx.products) ? tx.products[0] : tx.products;
    const prod = (prodObj ?? null) as {
      id?: string;
      title?: string;
      asset_url?: string | null;
      image_urls?: unknown;
    } | null;

    let fileMeta: { fileType: string; fileSize: string; fileName: string } | null = null;
    if (tx.status === "paid" && prod?.asset_url) {
      try {
        const m = await getPrivateAssetMetadata(
          admin,
          prod.asset_url,
          prod.title ?? "download"
        );
        fileMeta = {
          fileType: m.fileType,
          fileSize: m.fileSize,
          fileName: m.fileName,
        };
      } catch {
        fileMeta = null;
      }
    }

    if (tx.status === "paid" && tx.sale_id) {
      cookieStore.set(`purchase_${tx.sale_id}`, String(tx.sale_id), {
        httpOnly: true,
        sameSite: "strict",
        secure: process.env.NODE_ENV === "production",
        maxAge: 3600,
        path: "/",
      });
    }

    const review =
      tx.status === "paid" && tx.product_id
        ? await getOwnReviewForOrder(admin, String(tx.order_id), String(tx.product_id))
        : null;

    const thumb =
      Array.isArray(prod?.image_urls) && typeof prod.image_urls[0] === "string"
        ? prod.image_urls[0]
        : null;

    return NextResponse.json(
      {
        order: {
          orderId: String(tx.order_id),
          saleId: tx.sale_id ? String(tx.sale_id) : null,
          productId: String(tx.product_id),
          productTitle: prod?.title ?? "Digital Product",
          thumbnailUrl: thumb,
          orderType: "paid",
          amountPaid: Number(tx.verified_amount ?? tx.expected_amount ?? 0),
          status: String(tx.status),
          createdAt: String(tx.completed_at ?? tx.created_at),
          fileType: fileMeta?.fileType ?? null,
          fileSize: fileMeta?.fileSize ?? null,
          fileName: fileMeta?.fileName ?? null,
          canDownload: tx.status === "paid" && Boolean(tx.sale_id),
          canReview: tx.status === "paid" && Boolean(tx.product_id),
          review: review
            ? {
                id: review.id,
                rating: review.rating,
                title: review.title,
                comment: review.comment,
              }
            : null,
        } satisfies OrderConfirmationDetail,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to load this order right now." },
      { status: 500 }
    );
  }
}
