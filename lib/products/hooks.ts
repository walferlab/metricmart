"use client";

import { useEffect, useState } from "react";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import { getBrowserSupabaseClient } from "./client";
import {
  AUTOCOMPLETE_LIMIT,
  CATEGORY_PAGE_SIZE,
  HOMEPAGE_SECTION_LIMIT,
  SEARCH_PAGE_SIZE,
  fetchCategoryProductsPage,
  fetchHomepageSections,
  fetchProductCategories,
  fetchProductSearch,
  fetchProductSection,
} from "./queries";
import { productKeys } from "./queryKeys";
import type {
  CategoryFilterParams,
  HomepageSection,
  ProductCategorySummary,
  ProductCursor,
  ProductSortOption,
  SearchFilterParams,
} from "./types";

export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [value, delayMs]);

  return debounced;
}

export function useHomepageSections(
  options: {
    limit?: number;
    maxCategories?: number;
    initialData?: HomepageSection[];
  } = {}
) {
  const { limit = HOMEPAGE_SECTION_LIMIT, maxCategories = 4, initialData } =
    options;

  return useQuery({
    queryKey: productKeys.homepage(limit, maxCategories),
    queryFn: ({ signal }) =>
      fetchHomepageSections(getBrowserSupabaseClient(), {
        limit,
        maxCategories,
        signal,
      }),
    initialData,
    staleTime: 10 * 60_000,
    gcTime: 30 * 60_000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });
}

export function useProductSection(options: {
  category?: string | null;
  sortBy?: ProductSortOption;
  limit?: number;
  enabled?: boolean;
}) {
  const {
    category = null,
    sortBy = "newest",
    limit = HOMEPAGE_SECTION_LIMIT,
    enabled = true,
  } = options;

  return useQuery({
    queryKey: productKeys.section({ category, sortBy, limit }),
    queryFn: ({ signal }) =>
      fetchProductSection(getBrowserSupabaseClient(), {
        category,
        sortBy,
        limit,
        signal,
      }),
    enabled,
    staleTime: 10 * 60_000,
    gcTime: 30 * 60_000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });
}

export function useProductCategories(initialData?: ProductCategorySummary[]) {
  return useQuery({
    queryKey: productKeys.categories(),
    queryFn: ({ signal }) =>
      fetchProductCategories(getBrowserSupabaseClient(), { signal }),
    initialData,
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });
}

export function useCategoryProductsInfinite(params: CategoryFilterParams = {}) {
  const {
    category = null,
    sortBy = "newest",
    limit = CATEGORY_PAGE_SIZE,
  } = params;

  return useInfiniteQuery({
    queryKey: productKeys.categoryList({
      category,
      sortBy,
      limit,
    }),
    initialPageParam: null as ProductCursor | null,
    queryFn: ({ pageParam, signal }) =>
      fetchCategoryProductsPage(getBrowserSupabaseClient(), {
        category,
        sortBy,
        limit,
        cursor: pageParam,
        signal,
      }),
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
    gcTime: 20 * 60_000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });
}

export function useProductSearchInfinite(params: SearchFilterParams) {
  const {
    query,
    category = null,
    sortBy = "relevance",
    limit = SEARCH_PAGE_SIZE,
  } = params;

  const trimmed = query.trim();

  return useInfiniteQuery({
    queryKey: productKeys.search({
      query: trimmed,
      category,
      sortBy,
      limit,
    }),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      fetchProductSearch(getBrowserSupabaseClient(), {
        query: trimmed,
        category,
        sortBy,
        limit,
        offset: pageParam,
        signal,
      }),
    getNextPageParam: (lastPage) => lastPage.nextOffset,
    enabled: trimmed.length > 0,
    staleTime: 5 * 60_000,
    gcTime: 20 * 60_000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });
}

export function useSearchAutocomplete(
  query: string,
  limit = AUTOCOMPLETE_LIMIT
) {
  const debouncedQuery = useDebouncedValue(query.trim(), 300);

  return useQuery({
    queryKey: productKeys.autocomplete(debouncedQuery, limit),
    queryFn: async ({ signal }) => {
      const res = await fetchProductSearch(getBrowserSupabaseClient(), {
        query: debouncedQuery,
        sortBy: "relevance",
        limit,
        offset: 0,
        signal,
      });
      return res.items;
    },
    enabled: debouncedQuery.length >= 2,
    staleTime: 5 * 60_000,
    gcTime: 15 * 60_000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });
}
