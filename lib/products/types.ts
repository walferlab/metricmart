export type ProductSortOption = "newest" | "price_asc" | "price_desc" | "popular";
export type SearchSortOption = "relevance" | ProductSortOption;

export interface ProductCardItem {
  id: string;
  title: string;
  category: string | null;
  price: number;
  discount: number;
  thumbnail_url: string | null;
  created_at: string;
  views?: number;
  relevance_score?: number;
}

export interface ProductPropertyItem {
  label: string;
  value: string | number;
}

export interface ProductDetailItem {
  id: string;
  seller_id: string;
  title: string;
  description: string | null;
  category: string | null;
  price: number;
  image_urls: string[];
  properties: ProductPropertyItem[] | Record<string, string | number> | null;
  discount: number;
  views: number;
  is_live: boolean;
  created_at: string;
}

export interface HomepageSection {
  section_key: string;
  section_title: string;
  category: string | null;
  sort_by: ProductSortOption;
  destination_href: string;
  products: ProductCardItem[];
}

export interface ProductCategorySummary {
  category: string;
  product_count: number;
}

export interface ProductCursor {
  created_at: string;
  price: number;
  views: number;
  id: string;
}

export interface PaginatedProductsResponse {
  items: ProductCardItem[];
  nextCursor: ProductCursor | null;
  hasMore: boolean;
}

export interface SearchProductsResponse {
  items: ProductCardItem[];
  nextOffset: number | null;
  hasMore: boolean;
}

export interface CategoryFilterParams {
  category?: string | null;
  sortBy?: ProductSortOption;
  limit?: number;
}

export interface SearchFilterParams {
  query: string;
  category?: string | null;
  sortBy?: SearchSortOption;
  limit?: number;
}
