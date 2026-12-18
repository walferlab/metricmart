import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  CategoryFilterParams,
  HomepageSection,
  PaginatedProductsResponse,
  ProductCardItem,
  ProductCategorySummary,
  ProductCursor,
  ProductDetailItem,
  ProductSortOption,
  SearchFilterParams,
  SearchProductsResponse,
} from "./types";

export const HOMEPAGE_SECTION_LIMIT = 10;
export const CATEGORY_PAGE_SIZE = 24;
export const SEARCH_PAGE_SIZE = 24;
export const AUTOCOMPLETE_LIMIT = 6;

export const PRODUCT_DETAIL_SELECT =
  "id, seller_id, title, description, category, price, image_urls, properties, discount, views, is_live, created_at";

interface RawProductCardRow {
  id: string;
  title: string;
  category: string | null;
  price: number | string;
  discount: number | null;
  thumbnail_url?: string | null;
  created_at: string;
  views?: number | null;
  relevance_score?: number | null;
}

interface RawHomepageSectionRow {
  section_key: string;
  section_title: string;
  category: string | null;
  sort_by: string;
  products: RawProductCardRow[] | null;
}

function normalizeCardItem(row: RawProductCardRow): ProductCardItem {
  return {
    id: row.id,
    title: row.title,
    category: row.category ?? null,
    price: Number(row.price ?? 0),
    discount: Number(row.discount ?? 0),
    thumbnail_url: row.thumbnail_url ?? null,
    created_at: row.created_at,
    ...(row.views !== undefined && row.views !== null
      ? { views: Number(row.views) }
      : {}),
    ...(row.relevance_score !== undefined && row.relevance_score !== null
      ? { relevance_score: Number(row.relevance_score) }
      : {}),
  };
}

function buildSectionDestinationHref(
  sectionKey: string,
  category: string | null,
  sortBy: ProductSortOption
): string {
  if (category) {
    return `/discover?category=${encodeURIComponent(category)}`;
  }
  if (sectionKey === "trending" || sortBy === "popular") {
    return "/discover?sort=popular";
  }
  return "/discover?sort=newest";
}

function buildCursor(item: ProductCardItem): ProductCursor {
  return {
    created_at: item.created_at,
    price: Number(item.price ?? 0),
    views: Number(item.views ?? 0),
    id: item.id,
  };
}

/**
 * 1. Homepage product sections (batched single RPC call).
 */
export async function fetchHomepageSections(
  client: SupabaseClient,
  options: { limit?: number; maxCategories?: number; signal?: AbortSignal } = {}
): Promise<HomepageSection[]> {
  const { limit = HOMEPAGE_SECTION_LIMIT, maxCategories = 4, signal } = options;

  let query = client.rpc("get_homepage_sections", {
    p_limit: limit,
    p_max_categories: maxCategories,
  });

  if (signal) {
    query = query.abortSignal(signal);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(error.message || "Failed to load homepage sections");
  }

  const rows = (data ?? []) as RawHomepageSectionRow[];
  return rows.map((row) => {
    const sortBy = (row.sort_by as ProductSortOption) || "newest";
    const items = Array.isArray(row.products)
      ? row.products.map(normalizeCardItem)
      : [];
    return {
      section_key: row.section_key,
      section_title: row.section_title,
      category: row.category,
      sort_by: sortBy,
      destination_href: buildSectionDestinationHref(
        row.section_key,
        row.category,
        sortBy
      ),
      products: items,
    };
  });
}

/**
 * 2. Category / sorted product listings with keyset cursor pagination (24 per page).
 */
export async function fetchCategoryProductsPage(
  client: SupabaseClient,
  params: CategoryFilterParams & {
    cursor?: ProductCursor | null;
    signal?: AbortSignal;
  } = {}
): Promise<PaginatedProductsResponse> {
  const {
    category = null,
    sortBy = "newest",
    limit = CATEGORY_PAGE_SIZE,
    cursor = null,
    signal,
  } = params;

  const pageSize = Math.min(Math.max(limit, 1), 48);

  let query = client.rpc("list_products", {
    p_category: category?.trim() || null,
    p_min_price: null,
    p_max_price: null,
    p_sort_by: sortBy,
    p_limit: pageSize + 1,
    p_cursor_created_at: cursor?.created_at ?? null,
    p_cursor_price: cursor?.price ?? null,
    p_cursor_views: cursor?.views ?? null,
    p_cursor_id: cursor?.id ?? null,
  });

  if (signal) {
    query = query.abortSignal(signal);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(error.message || "Failed to load products");
  }

  const rows = ((data ?? []) as RawProductCardRow[]).map(normalizeCardItem);
  const hasMore = rows.length > pageSize;
  const items = hasMore ? rows.slice(0, pageSize) : rows;
  const lastItem = items.length > 0 ? items[items.length - 1] : null;

  return {
    items,
    hasMore,
    nextCursor: hasMore && lastItem ? buildCursor(lastItem) : null,
  };
}

/**
 * Standalone product section query (supports custom category, sort, and limit).
 */
export async function fetchProductSection(
  client: SupabaseClient,
  options: {
    category?: string | null;
    sortBy?: ProductSortOption;
    limit?: number;
    signal?: AbortSignal;
  } = {}
): Promise<ProductCardItem[]> {
  const {
    category = null,
    sortBy = "newest",
    limit = HOMEPAGE_SECTION_LIMIT,
    signal,
  } = options;

  let query = client.rpc("list_products", {
    p_category: category?.trim() || null,
    p_min_price: null,
    p_max_price: null,
    p_sort_by: sortBy,
    p_limit: limit,
    p_cursor_created_at: null,
    p_cursor_price: null,
    p_cursor_views: null,
    p_cursor_id: null,
  });

  if (signal) {
    query = query.abortSignal(signal);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(error.message || "Failed to load product section");
  }

  return ((data ?? []) as RawProductCardRow[]).map(normalizeCardItem);
}

/**
 * 3. Centralized global product search (FTS + trigram + category + sorting).
 */
export async function fetchProductSearch(
  client: SupabaseClient,
  params: SearchFilterParams & { offset?: number; signal?: AbortSignal }
): Promise<SearchProductsResponse> {
  const trimmed = params.query.trim();
  if (!trimmed) {
    return { items: [], nextOffset: null, hasMore: false };
  }

  const {
    category = null,
    sortBy = "relevance",
    limit = SEARCH_PAGE_SIZE,
    offset = 0,
    signal,
  } = params;

  const pageSize = Math.min(Math.max(limit, 1), 48);

  let query = client.rpc("search_products", {
    p_query: trimmed,
    p_category: category?.trim() || null,
    p_min_price: null,
    p_max_price: null,
    p_sort_by: sortBy,
    p_limit: pageSize + 1,
    p_offset: offset,
  });

  if (signal) {
    query = query.abortSignal(signal);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(error.message || "Failed to search products");
  }

  const rows = ((data ?? []) as RawProductCardRow[]).map(normalizeCardItem);
  const hasMore = rows.length > pageSize;
  const items = hasMore ? rows.slice(0, pageSize) : rows;

  return {
    items,
    hasMore,
    nextOffset: hasMore ? offset + items.length : null,
  };
}

/**
 * Active categories summary for navigation and filter menus.
 */
export async function fetchProductCategories(
  client: SupabaseClient,
  options: { signal?: AbortSignal } = {}
): Promise<ProductCategorySummary[]> {
  let query = client.rpc("get_product_categories");
  if (options.signal) {
    query = query.abortSignal(options.signal);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(error.message || "Failed to load categories");
  }

  return (
    (data ?? []) as Array<{ category: string; product_count: number | string }>
  ).map((row) => ({
    category: row.category,
    product_count: Number(row.product_count ?? 0),
  }));
}

/**
 * Individual product details (loads description, properties, and image_urls only on detail page).
 */
export async function fetchProductDetails(
  client: SupabaseClient,
  id: string
): Promise<ProductDetailItem | null> {
  if (!id.trim()) return null;

  const { data, error } = await client
    .from("products")
    .select(PRODUCT_DETAIL_SELECT)
    .eq("id", id)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return {
    id: data.id,
    seller_id: data.seller_id,
    title: data.title,
    description: data.description ?? null,
    category: data.category ?? null,
    price: Number(data.price ?? 0),
    image_urls: Array.isArray(data.image_urls) ? data.image_urls : [],
    properties: data.properties ?? null,
    discount: Number(data.discount ?? 0),
    views: Number(data.views ?? 0),
    is_live: Boolean(data.is_live),
    created_at: data.created_at,
  };
}
