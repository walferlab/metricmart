import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { verifyCheckoutTokenHash } from "@/lib/payments/cashfree";

if (typeof window !== "undefined") {
  throw new Error("Verified order helpers must only run on the server");
}

const ORDER_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const SALE_ID_RE = /^[a-zA-Z0-9]{11}$/;

export interface VerifiedOrderRef {
  orderId: string;
  productId: string;
  kind: "paid" | "free";
}

export interface OwnReviewRecord {
  id: string;
  rating: number;
  title: string | null;
  comment: string;
  updated_at: string;
}

export function isMissingRelationError(
  error: { code?: string; message?: string } | null | undefined,
  needle?: string
): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  if (needle && error.message?.toLowerCase().includes(needle.toLowerCase())) {
    return true;
  }
  return false;
}

/**
 * Resolves all completed orders (paid Cashfree/legacy + claimed free orders)
 * cryptographically bound to the caller's HTTP-only cookies or authenticated session.
 * Never trusts client-supplied order IDs without matching server-verified tokens.
 */
export async function getCallerVerifiedOrders(
  admin: SupabaseClient,
  authUserId?: string | null,
  filterProductId?: string | null
): Promise<VerifiedOrderRef[]> {
  const cookieStore = await cookies();
  const allCookies = cookieStore.getAll();

  const paidOrderTokens = new Map<string, string>();
  const freeOrderTokens = new Map<string, string>();
  const saleCookieIds = new Set<string>();

  for (const c of allCookies) {
    if (c.name.startsWith("mm_cf_order_")) {
      const id = c.name.slice("mm_cf_order_".length);
      if (ORDER_ID_RE.test(id) && c.value) paidOrderTokens.set(id, c.value);
    } else if (c.name.startsWith("mm_zap_order_")) {
      const id = c.name.slice("mm_zap_order_".length);
      if (ORDER_ID_RE.test(id) && c.value && !paidOrderTokens.has(id)) {
        paidOrderTokens.set(id, c.value);
      }
    } else if (c.name.startsWith("mm_free_order_")) {
      const id = c.name.slice("mm_free_order_".length);
      if (ORDER_ID_RE.test(id) && c.value) freeOrderTokens.set(id, c.value);
    } else if (c.name.startsWith("purchase_")) {
      const sid = c.name.slice("purchase_".length);
      if (SALE_ID_RE.test(sid) && c.value === sid) saleCookieIds.add(sid);
    }
  }

  const verified = new Map<string, VerifiedOrderRef>();

  // 1. Authenticated paid transactions
  if (authUserId) {
    let q = admin
      .from("payment_transactions")
      .select("order_id, product_id, status")
      .eq("buyer_user_id", authUserId)
      .eq("status", "paid");
    if (filterProductId) q = q.eq("product_id", filterProductId);

    const { data } = await q.limit(100);
    for (const row of data ?? []) {
      if (row.order_id && row.product_id) {
        verified.set(`${row.order_id}:${row.product_id}`, {
          orderId: String(row.order_id),
          productId: String(row.product_id),
          kind: "paid",
        });
      }
    }
  }

  // 2. Cookie-authenticated paid transactions
  if (paidOrderTokens.size > 0) {
    let q = admin
      .from("payment_transactions")
      .select("order_id, product_id, buyer_user_id, checkout_token_hash, status")
      .in("order_id", Array.from(paidOrderTokens.keys()))
      .eq("status", "paid");
    if (filterProductId) q = q.eq("product_id", filterProductId);

    const { data } = await q;
    for (const row of data ?? []) {
      const token = paidOrderTokens.get(String(row.order_id));
      const isAuthOwner = Boolean(
        row.buyer_user_id && authUserId && row.buyer_user_id === authUserId
      );
      const isCookieOwner = verifyCheckoutTokenHash(
        token,
        row.checkout_token_hash
      );
      const ownerOk = row.buyer_user_id
        ? isAuthOwner || isCookieOwner
        : isCookieOwner;

      if (ownerOk && row.order_id && row.product_id) {
        verified.set(`${row.order_id}:${row.product_id}`, {
          orderId: String(row.order_id),
          productId: String(row.product_id),
          kind: "paid",
        });
      }
    }
  }

  // 3. Legacy purchase_<saleId> cookie sales
  if (saleCookieIds.size > 0) {
    let q = admin
      .from("sales")
      .select("id, product_id, provider_order_id, status")
      .in("id", Array.from(saleCookieIds))
      .eq("status", "completed");
    if (filterProductId) q = q.eq("product_id", filterProductId);

    const { data } = await q;
    for (const row of data ?? []) {
      const resolvedOrderId = row.provider_order_id
        ? String(row.provider_order_id)
        : String(row.id);
      if (row.product_id && !verified.has(`${resolvedOrderId}:${row.product_id}`)) {
        verified.set(`${resolvedOrderId}:${row.product_id}`, {
          orderId: resolvedOrderId,
          productId: String(row.product_id),
          kind: "paid",
        });
      }
    }
  }

  // 4. Verified free product orders (non-fatal if migration hasn't run remotely yet)
  if (freeOrderTokens.size > 0) {
    let q = admin
      .from("free_orders")
      .select("id, product_id, claim_token_hash")
      .in("id", Array.from(freeOrderTokens.keys()));
    if (filterProductId) q = q.eq("product_id", filterProductId);

    const { data, error } = await q;
    if (!error && data) {
      for (const row of data) {
        const token = freeOrderTokens.get(String(row.id));
        if (
          verifyCheckoutTokenHash(token, row.claim_token_hash) &&
          row.id &&
          row.product_id
        ) {
          verified.set(`${row.id}:${row.product_id}`, {
            orderId: String(row.id),
            productId: String(row.product_id),
            kind: "free",
          });
        }
      }
    }
  }

  return Array.from(verified.values());
}

/**
 * Loads the caller's own review for a single product without exposing order_id to public APIs.
 */
export async function getOwnReviewForOrder(
  admin: SupabaseClient,
  orderId: string,
  productId: string
): Promise<OwnReviewRecord | null> {
  const { data, error } = await admin
    .from("product_reviews")
    .select("id, rating, title, comment, updated_at")
    .eq("order_id", orderId)
    .eq("product_id", productId)
    .maybeSingle();

  if (error || !data) return null;
  return {
    id: String(data.id),
    rating: Number(data.rating),
    title: typeof data.title === "string" && data.title.trim() ? data.title.trim() : null,
    comment: String(data.comment),
    updated_at: String(data.updated_at),
  };
}
