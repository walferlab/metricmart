import type { ProductSortOption, SearchSortOption } from "./types";

export const productKeys = {
  all: ["products"] as const,

  homepage: (limit: number, maxCategories: number) =>
    ["products", "homepage", { limit, maxCategories }] as const,

  section: (params: {
    category?: string | null;
    sortBy: ProductSortOption;
    limit: number;
  }) =>
    [
      "products",
      "section",
      {
        category: params.category?.trim().toLowerCase() || null,
        sortBy: params.sortBy,
        limit: params.limit,
      },
    ] as const,

  categories: () => ["products", "categories"] as const,

  categoryList: (params: {
    category?: string | null;
    sortBy: ProductSortOption;
    limit: number;
  }) =>
    [
      "products",
      "list",
      {
        category: params.category?.trim().toLowerCase() || null,
        sortBy: params.sortBy,
        limit: params.limit,
      },
    ] as const,

  search: (params: {
    query: string;
    category?: string | null;
    sortBy: SearchSortOption;
    limit: number;
  }) =>
    [
      "products",
      "search",
      {
        query: params.query.trim().toLowerCase(),
        category: params.category?.trim().toLowerCase() || null,
        sortBy: params.sortBy,
        limit: params.limit,
      },
    ] as const,

  autocomplete: (query: string, limit: number) =>
    [
      "products",
      "autocomplete",
      { query: query.trim().toLowerCase(), limit },
    ] as const,
};
