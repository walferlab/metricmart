import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/SupabaseAdmin";
import { createClient as createServerClient } from "@/utils/SupabaseServer";
import {
  ORDER_ID_RE,
  verifyAndReconcileCashfreeOrder,
  verifyCheckoutTokenHash,
} from "@/lib/payments/cashfree";

export interface OrderReviewSummary {
  id: string;
  rating: number;
  title: string | null;
  comment: string;
}

export interface OrderHistoryItem {
  orderId: string;
  saleId: string | null;
  productId: string | null;
  productTitle: string;
  thumbnailUrl: string | null;
  amountPaid: number;
  currency: string;
  status: string;
  orderType: "paid" | "free";
  provider: string;
  utr: string | null;
  createdAt: string;
  paidAt: string | null;
  canDownload: boolean;
  canReview: boolean;
  review: OrderReviewSummary | null;
}

const SALE_ID_RE = /^[a-zA-Z0-9]{11}$/;
const FREE_ORDER_ID_RE = /^MMF[A-Z0-9]{12,40}$/;

export async function GET() {
  try {
    const cookieStore = await cookies();
    const allCookies = cookieStore.getAll();

    const orderTokens = new Map<string, string>();
    const freeOrderTokens = new Map<string, string>();
    const saleCookieIds = new Set<string>();

    for (const c of allCookies) {
      if (c.name.startsWith("mm_cf_order_")) {
        const orderId = c.name.slice("mm_cf_order_".length);
        if (ORDER_ID_RE.test(orderId) && c.value) {
          orderTokens.set(orderId, c.value);
        }
      } else if (c.name.startsWith("mm_zap_order_")) {
        const orderId = c.name.slice("mm_zap_order_".length);
        if (ORDER_ID_RE.test(orderId) && c.value && !orderTokens.has(orderId)) {
          orderTokens.set(orderId, c.value);
        }
      } else if (c.name.startsWith("mm_free_order_")) {
        const orderId = c.name.slice("mm_free_order_".length);
        if (FREE_ORDER_ID_RE.test(orderId) && c.value) {
          freeOrderTokens.set(orderId, c.value);
        }
      } else if (c.name.startsWith("purchase_")) {
        const saleId = c.name.slice("purchase_".length);
        if (SALE_ID_RE.test(saleId) && c.value === saleId) {
          saleCookieIds.add(saleId);
        }
      }
    }

    const serverSupabase = await createServerClient();
    const {
      data: { user },
    } = await serverSupabase.auth.getUser();

    const admin = createAdminClient();
    const matchedTxMap = new Map<string, Record<string, unknown>>();

    if (user?.id) {
      const { data: userTxs } = await admin
        .from("payment_transactions")
        .select(
          "id, order_id, sale_id, product_id, buyer_user_id, checkout_token_hash, expected_amount, verified_amount, currency, status, provider, provider_utr, created_at, completed_at, products(id, title, thumbnail_url:image_urls->>0)"
        )
        .eq("buyer_user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50);

      for (const tx of userTxs ?? []) {
        matchedTxMap.set(tx.order_id, tx as unknown as Record<string, unknown>);
      }
    }

    if (orderTokens.size > 0) {
      const { data: cookieTxs } = await admin
        .from("payment_transactions")
        .select(
          "id, order_id, sale_id, product_id, buyer_user_id, checkout_token_hash, expected_amount, verified_amount, currency, status, provider, provider_utr, created_at, completed_at, products(id, title, thumbnail_url:image_urls->>0)"
        )
        .in("order_id", Array.from(orderTokens.keys()))
        .order("created_at", { ascending: false });

      for (const tx of cookieTxs ?? []) {
        const rawCookie = orderTokens.get(tx.order_id);
        const isAuthOwner = Boolean(
          tx.buyer_user_id && user?.id && tx.buyer_user_id === user.id
        );
        const isCookieOwner = verifyCheckoutTokenHash(
          rawCookie,
          tx.checkout_token_hash
        );
        const ownerOk = tx.buyer_user_id
          ? isAuthOwner || isCookieOwner
          : isCookieOwner;

        if (ownerOk) {
          matchedTxMap.set(tx.order_id, tx as unknown as Record<string, unknown>);
        }
      }
    }

    const items: OrderHistoryItem[] = [];
    const coveredSaleIds = new Set<string>();

    for (const rawTx of matchedTxMap.values()) {
      let status = String(rawTx.status);
      let saleId = (rawTx.sale_id as string | null) ?? null;

      if (
        rawTx.provider === "cashfree" &&
        (status === "pending" || status === "processing")
      ) {
        const outcome = await verifyAndReconcileCashfreeOrder(
          admin,
          String(rawTx.order_id),
          { timeoutMs: 4000 }
        );
        status = outcome.status;
        if (outcome.saleId) {
          saleId = outcome.saleId;
        }
      }

      if (status === "paid" && saleId) {
        coveredSaleIds.add(saleId);
        if (!saleCookieIds.has(saleId)) {
          cookieStore.set(`purchase_${saleId}`, saleId, {
            httpOnly: true,
            sameSite: "strict",
            secure: process.env.NODE_ENV === "production",
            maxAge: 3600,
            path: "/",
          });
        }
      }

      const productObj = Array.isArray(rawTx.products)
        ? rawTx.products[0]
        : rawTx.products;
      const product = (productObj ?? null) as {
        id?: string;
        title?: string;
        thumbnail_url?: string | null;
      } | null;

      const productId = (rawTx.product_id as string | null) ?? product?.id ?? null;

      items.push({
        orderId: String(rawTx.order_id),
        saleId,
        productId,
        productTitle: product?.title ?? "Digital Product",
        thumbnailUrl: product?.thumbnail_url ?? null,
        amountPaid: Number(rawTx.verified_amount ?? rawTx.expected_amount ?? 0),
        currency: String(rawTx.currency ?? "INR"),
        status,
        orderType: "paid",
        provider: String(rawTx.provider ?? "cashfree"),
        utr: (rawTx.provider_utr as string | null) ?? null,
        createdAt: String(rawTx.created_at),
        paidAt: (rawTx.completed_at as string | null) ?? null,
        canDownload: status === "paid" && Boolean(saleId),
        canReview: status === "paid" && Boolean(productId),
        review: null,
      });
    }

    // Legacy Razorpay/cookie-only purchases from `sales`
    const missingSaleIds = Array.from(saleCookieIds).filter(
      (sid) => !coveredSaleIds.has(sid)
    );
    if (missingSaleIds.length > 0) {
      const { data: legacySales } = await admin
        .from("sales")
        .select(
          "id, product_id, amount_paid, status, payment_provider, provider_order_id, razorpay_payment_id, provider_utr, created_at, products(id, title, thumbnail_url:image_urls->>0)"
        )
        .in("id", missingSaleIds)
        .order("created_at", { ascending: false });

      for (const s of legacySales ?? []) {
        const productObj = Array.isArray(s.products)
          ? s.products[0]
          : s.products;
        const product = (productObj ?? null) as {
          id?: string;
          title?: string;
          thumbnail_url?: string | null;
        } | null;
        const resolvedOrderId = s.provider_order_id ?? s.razorpay_payment_id ?? s.id;
        const productId = s.product_id ?? product?.id ?? null;

        items.push({
          orderId: resolvedOrderId,
          saleId: s.id,
          productId,
          productTitle: product?.title ?? "Digital Product",
          thumbnailUrl: product?.thumbnail_url ?? null,
          amountPaid: Number(s.amount_paid ?? 0),
          currency: "INR",
          status: s.status === "completed" ? "paid" : String(s.status ?? "paid"),
          orderType: "paid",
          provider: s.payment_provider ?? "razorpay",
          utr: s.provider_utr ?? null,
          createdAt: String(s.created_at),
          paidAt: String(s.created_at),
          canDownload: s.status === "completed",
          canReview: s.status === "completed" && Boolean(productId),
          review: null,
        });
      }
    }

    // Completed free product claims from `free_orders` (non-fatal if migration pending)
    if (freeOrderTokens.size > 0) {
      const { data: freeRows, error: freeErr } = await admin
        .from("free_orders")
        .select(
          "id, product_id, claim_token_hash, created_at, products(id, title, thumbnail_url:image_urls->>0)"
        )
        .in("id", Array.from(freeOrderTokens.keys()))
        .order("created_at", { ascending: false });

      if (!freeErr && freeRows) {
        for (const f of freeRows) {
          const rawCookie = freeOrderTokens.get(String(f.id));
          if (!verifyCheckoutTokenHash(rawCookie, f.claim_token_hash)) continue;

          const productObj = Array.isArray(f.products)
            ? f.products[0]
            : f.products;
          const product = (productObj ?? null) as {
            id?: string;
            title?: string;
            thumbnail_url?: string | null;
          } | null;
          const productId = (f.product_id as string | null) ?? product?.id ?? null;

          items.push({
            orderId: String(f.id),
            saleId: null,
            productId,
            productTitle: product?.title ?? "Digital Product",
            thumbnailUrl: product?.thumbnail_url ?? null,
            amountPaid: 0,
            currency: "INR",
            status: "completed",
            orderType: "free",
            provider: "free",
            utr: null,
            createdAt: String(f.created_at),
            paidAt: String(f.created_at),
            canDownload: Boolean(productId),
            canReview: Boolean(productId),
            review: null,
          });
        }
      }
    }

    // Attach verified owner's existing review to each order (non-fatal if migration pending)
    const reviewOrderIds = items
      .filter((i) => i.canReview)
      .map((i) => i.orderId);

    if (reviewOrderIds.length > 0) {
      const { data: myReviews, error: revErr } = await admin
        .from("product_reviews")
        .select("id, order_id, product_id, rating, title, comment")
        .in("order_id", reviewOrderIds);

      if (!revErr && myReviews) {
        const revMap = new Map<string, OrderReviewSummary>();
        for (const r of myReviews) {
          revMap.set(`${r.order_id}:${r.product_id}`, {
            id: String(r.id),
            rating: Number(r.rating),
            title:
              typeof r.title === "string" && r.title.trim()
                ? r.title.trim()
                : null,
            comment: String(r.comment),
          });
        }
        for (const item of items) {
          if (item.productId) {
            item.review = revMap.get(`${item.orderId}:${item.productId}`) ?? null;
          }
        }
      }
    }

    items.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    return NextResponse.json({ orders: items });
  } catch {
    return NextResponse.json(
      { error: "Unable to load orders right now." },
      { status: 500 }
    );
  }
}
