import { cache } from "react";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type {
  ProductCardItem,
  ProductDetailItem,
  ProductPricingType,
} from "@/lib/products/types";

export interface PublicStorefront {
  id: string;
  full_name: string;
  store_handle: string;
  bio: string | null;
  avg_rating: number | null;
  review_count: number;
}

export interface PublicProductStoreMeta {
  store_name: string;
  store_handle: string | null;
  pricing_type: ProductPricingType;
  suggested_price: number | null;
  discount_percent: number;
  avg_rating: number | null;
  review_count: number;
}

function getPrivilegedServerClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key =
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !key) {
    return null;
  }

  return createSupabaseClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          next: { revalidate: 60 },
        }),
    },
  });
}

function normalizePricingType(
  raw: unknown,
  price: number
): ProductPricingType {
  if (raw === "free" || raw === "pay_what_you_want" || raw === "fixed") {
    return raw;
  }
  return price <= 0 ? "free" : "fixed";
}

function firstImageUrl(imageUrls: unknown): string | null {
  if (Array.isArray(imageUrls) && typeof imageUrls[0] === "string") {
    return imageUrls[0];
  }
  return null;
}

async function fetchStatsMap(
  client: NonNullable<ReturnType<typeof getPrivilegedServerClient>>,
  productIds: string[]
): Promise<Map<string, { avg_rating: number | null; review_count: number }>> {
  const stats = new Map<
    string,
    { avg_rating: number | null; review_count: number }
  >();
  if (productIds.length === 0) return stats;

  const { data, error } = await client
    .from("product_discovery_stats")
    .select("product_id, avg_rating, review_count")
    .in("product_id", productIds);

  if (!error && data) {
    for (const row of data) {
      stats.set(String(row.product_id), {
        avg_rating:
          row.avg_rating != null ? Number(row.avg_rating) : null,
        review_count: Number(row.review_count ?? 0),
      });
    }
  }
  return stats;
}

/**
 * Fetches public storefront metadata (`id, full_name, store_handle, bio` only —
 * zero PII) plus published products and aggregated ratings across the store.
 */
export const getPublicStorefrontByHandle = cache(
  async (
    rawHandle: string
  ): Promise<{ store: PublicStorefront; products: ProductCardItem[] } | null> => {
    const clean = rawHandle.trim().toLowerCase().replace(/^@+/, "");
    if (!clean || !/^[a-z0-9][a-z0-9_-]{1,31}$/.test(clean)) {
      return null;
    }

    const client = getPrivilegedServerClient();
    if (!client) return null;

    const { data: seller, error: sellerError } = await client
      .from("sellers")
      .select("id, full_name, store_handle, bio")
      .ilike("store_handle", clean)
      .limit(1)
      .maybeSingle();

    if (sellerError || !seller || !seller.store_handle) {
      return null;
    }

    const cleanName =
      typeof seller.full_name === "string" && seller.full_name.trim()
        ? seller.full_name.trim().replace(/^@+/, "")
        : String(seller.store_handle).trim().replace(/^@+/, "");

    const { data: productRows } = await client
      .from("products")
      .select(
        "id, seller_id, title, category, price, discount, discount_percent, pricing_type, suggested_price, image_urls, views, created_at"
      )
      .eq("seller_id", seller.id)
      .eq("is_live", true)
      .order("created_at", { ascending: false });

    const productIds = (productRows ?? []).map((r) => String(r.id));
    const statsMap = await fetchStatsMap(client, productIds);

    let weightedSum = 0;
    let totalReviews = 0;

    const products: ProductCardItem[] = (productRows ?? []).map((row) => {
      const id = String(row.id);
      const price = Number(row.price ?? 0);
      const discount =
        row.discount_percent != null
          ? Number(row.discount_percent)
          : Number(row.discount ?? 0);
      const stat = statsMap.get(id);
      const avgRating = stat?.avg_rating ?? null;
      const reviewCount = stat?.review_count ?? 0;

      if (avgRating !== null && reviewCount > 0) {
        weightedSum += avgRating * reviewCount;
        totalReviews += reviewCount;
      }

      return {
        id,
        seller_id: String(seller.id),
        store_name: cleanName,
        store_handle: String(seller.store_handle).trim().toLowerCase(),
        title: String(row.title ?? "Untitled Product"),
        category: row.category ?? null,
        price,
        discount,
        pricing_type: normalizePricingType(row.pricing_type, price),
        suggested_price:
          row.suggested_price != null ? Number(row.suggested_price) : null,
        discount_percent: discount,
        avg_rating: avgRating,
        review_count: reviewCount,
        thumbnail_url: firstImageUrl(row.image_urls),
        created_at: String(row.created_at),
        views: Number(row.views ?? 0),
      };
    });

    const store: PublicStorefront = {
      id: String(seller.id),
      full_name: cleanName,
      store_handle: String(seller.store_handle).trim().toLowerCase(),
      bio:
        typeof seller.bio === "string" && seller.bio.trim()
          ? seller.bio.trim()
          : null,
      avg_rating:
        totalReviews > 0
          ? Math.round((weightedSum / totalReviews) * 10) / 10
          : null,
      review_count: totalReviews,
    };

    return { store, products };
  }
);

/**
 * Batch-resolves public store metadata, pricing modes, and aggregated ratings
 * in minimal non-PII server queries.
 */
export async function getPublicProductStoreMetaMap(
  productIds: string[]
): Promise<Record<string, PublicProductStoreMeta>> {
  const uniqueIds = Array.from(
    new Set(productIds.map((id) => id.trim()).filter(Boolean))
  ).slice(0, 50);

  if (uniqueIds.length === 0) return {};

  const client = getPrivilegedServerClient();
  if (!client) return {};

  const [{ data: prodRows, error: prodError }, statsMap] = await Promise.all([
    client
      .from("products")
      .select(
        "id, seller_id, price, discount, discount_percent, pricing_type, suggested_price"
      )
      .in("id", uniqueIds),
    fetchStatsMap(client, uniqueIds),
  ]);

  if (prodError || !prodRows || prodRows.length === 0) {
    return {};
  }

  const sellerIds = Array.from(
    new Set(
      prodRows
        .map((r) => (typeof r.seller_id === "string" ? r.seller_id : null))
        .filter((v): v is string => Boolean(v))
    )
  );

  const sellerMap = new Map<
    string,
    { full_name: string; store_handle: string | null }
  >();
  if (sellerIds.length > 0) {
    const { data: sellers } = await client
      .from("sellers")
      .select("id, full_name, store_handle")
      .in("id", sellerIds);

    for (const s of sellers ?? []) {
      const handle =
        typeof s.store_handle === "string" && s.store_handle.trim()
          ? s.store_handle.trim().toLowerCase()
          : null;
      const name =
        typeof s.full_name === "string" && s.full_name.trim()
          ? s.full_name.trim().replace(/^@+/, "")
          : handle
            ? handle.replace(/^@+/, "")
            : "Creator Store";
      sellerMap.set(String(s.id), { full_name: name, store_handle: handle });
    }
  }

  const out: Record<string, PublicProductStoreMeta> = {};
  for (const row of prodRows) {
    const id = String(row.id);
    const seller = sellerMap.get(String(row.seller_id));
    const price = Number(row.price ?? 0);
    const discountPct =
      row.discount_percent != null
        ? Number(row.discount_percent)
        : Number(row.discount ?? 0);
    const stat = statsMap.get(id);

    out[id] = {
      store_name: seller?.full_name ?? "Creator Store",
      store_handle: seller?.store_handle ?? null,
      pricing_type: normalizePricingType(row.pricing_type, price),
      suggested_price:
        row.suggested_price != null ? Number(row.suggested_price) : null,
      discount_percent: discountPct,
      avg_rating: stat?.avg_rating ?? null,
      review_count: stat?.review_count ?? 0,
    };
  }

  return out;
}

export async function enrichProductCards(
  products: ProductCardItem[]
): Promise<ProductCardItem[]> {
  if (products.length === 0) return products;
  const meta = await getPublicProductStoreMetaMap(products.map((p) => p.id));
  return products.map((p) => {
    const m = meta[p.id];
    if (!m) return p;
    return {
      ...p,
      store_name: m.store_name,
      store_handle: m.store_handle,
      pricing_type: m.pricing_type,
      suggested_price: m.suggested_price,
      discount_percent: m.discount_percent,
      avg_rating: m.avg_rating,
      review_count: m.review_count,
      discount: m.discount_percent > 0 ? m.discount_percent : p.discount,
    };
  });
}

export async function enrichProductDetail(
  detail: ProductDetailItem
): Promise<ProductDetailItem> {
  const meta = await getPublicProductStoreMetaMap([detail.id]);
  const m = meta[detail.id];
  if (!m) return detail;
  return {
    ...detail,
    store_name: m.store_name,
    store_handle: m.store_handle,
    pricing_type: m.pricing_type,
    suggested_price: m.suggested_price,
    discount_percent: m.discount_percent,
    avg_rating: m.avg_rating,
    review_count: m.review_count,
    discount: m.discount_percent > 0 ? m.discount_percent : detail.discount,
  };
}
