"use client";

import { useCallback, useEffect, useMemo, useRef, Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { AiSearch02Icon } from "@hugeicons/core-free-icons";
import ProductCard from "@/components/UI/ProductCard";
import ProductCardSkeleton from "@/components/UI/ProductCardSkeleton";
import Filters from "@/modules/features/Filters";
import { useProductSearchInfinite } from "@/lib/products/hooks";
import { SEARCH_PAGE_SIZE } from "@/lib/products/queries";
import {
  trackButtonClick,
  trackSearch,
  trackViewItemList,
} from "@/lib/analytics";
import type { SearchSortOption } from "@/lib/products/types";

function normalizeSearchSort(raw: string | null): SearchSortOption {
  if (
    raw === "relevance" ||
    raw === "newest" ||
    raw === "price_asc" ||
    raw === "price_desc" ||
    raw === "popular"
  ) {
    return raw;
  }
  return "relevance";
}

function SearchFeedContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Single source of truth: query comes directly from URL (?q=), driven by Navbar search
  const urlQuery = (searchParams.get("q") || "").trim();
  const urlCategory = searchParams.get("category") || null;
  const urlSort = normalizeSearchSort(searchParams.get("sort"));

  const updateUrlParams = useCallback(
    (updates: { category?: string | null; sort?: SearchSortOption }) => {
      const next = new URLSearchParams(searchParams.toString());
      next.delete("minPrice");
      next.delete("maxPrice");

      if (updates.category !== undefined) {
        if (updates.category) {
          next.set("category", updates.category);
        } else {
          next.delete("category");
        }
      }

      if (updates.sort !== undefined) {
        if (updates.sort && updates.sort !== "relevance") {
          next.set("sort", updates.sort);
        } else {
          next.delete("sort");
        }
      }

      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  const {
    data,
    isLoading,
    isFetching,
    isFetchingNextPage,
    isError,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useProductSearchInfinite({
    query: urlQuery,
    category: urlCategory,
    sortBy: urlSort,
    limit: SEARCH_PAGE_SIZE,
  });

  const products = useMemo(
    () => data?.pages.flatMap((page) => page.items) ?? [],
    [data]
  );

  const lastTrackedSearchRef = useRef<string>("");

  useEffect(() => {
    if (!urlQuery || isLoading || isFetching) return;
    const key = `${urlQuery}|${urlCategory ?? ""}|${urlSort}|${products.length}`;
    if (lastTrackedSearchRef.current === key) return;
    lastTrackedSearchRef.current = key;

    trackSearch({
      searchTerm: urlQuery,
      category: urlCategory,
      resultsCount: products.length,
    });

    if (products.length > 0) {
      trackViewItemList({
        listId: "search_results",
        listName: `Search: ${urlQuery}`,
        items: products.slice(0, 24).map((product, index) => ({
          item_id: product.id,
          item_name: product.title,
          item_category: product.category ?? undefined,
          price: product.price,
          index,
        })),
      });
    }
  }, [urlQuery, urlCategory, urlSort, isLoading, isFetching, products]);

  const observerTarget = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const target = observerTarget.current;
    if (!target || !hasNextPage || !urlQuery) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { threshold: 0.1, rootMargin: "150px" }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, urlQuery]);

  const handleClearFilters = useCallback(() => {
    updateUrlParams({
      category: null,
      sort: "relevance",
    });
  }, [updateUrlParams]);

  return (
    <div className="w-full flex flex-col gap-5 p-4 sm:p-0">
      <div className="flex flex-row items-center justify-between gap-2 pb-3 border-b border-gray-200 min-w-0">
        {urlQuery ? (
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <h1 className="text-base sm:text-xl font-general font-bold tracking-tight text-gray-900 truncate">
              Results for{" "}
              <span className="text-blue-600">&ldquo;{urlQuery}&rdquo;</span>
            </h1>
            {isFetching && !isLoading && !isFetchingNextPage && (
              <span className="text-xs font-general font-medium text-gray-400 shrink-0 hidden sm:inline">
                Updating...
              </span>
            )}
          </div>
        ) : (
          <h1 className="text-base sm:text-xl font-general font-bold tracking-tight text-gray-900 truncate min-w-0 flex-1">
            Search Products
          </h1>
        )}

        <Filters
          mode="search"
          category={urlCategory}
          sortBy={urlSort}
          onCategoryChange={(nextCat) => {
            trackButtonClick({
              label: `search_filter_category_${nextCat || "all"}`,
              location: "search_filters",
            });
            updateUrlParams({ category: nextCat });
          }}
          onSortChange={(nextSort) => {
            trackButtonClick({
              label: `search_sort_${nextSort}`,
              location: "search_filters",
            });
            updateUrlParams({ sort: normalizeSearchSort(nextSort) });
          }}
        />
      </div>

      {!urlQuery ? (
        <div className="text-center py-16 text-gray-500 font-general font-medium flex flex-col items-center gap-3">
          <HugeiconsIcon icon={AiSearch02Icon} size={28} />
          <p className="text-sm">
            Use the search bar above to search templates, courses, notes, and guides.
          </p>
          <Link
            href="/discover"
            className="px-4 py-2 rounded-lg text-xs font-general font-semibold bg-neutral-900 text-white hover:bg-neutral-800 transition-colors"
          >
            Browse all products
          </Link>
        </div>
      ) : isError ? (
        <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
          <p className="text-sm font-general font-medium text-red-600">
            Search is temporarily unavailable. Please try again.
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="px-4 py-2 rounded-lg text-xs font-general font-semibold bg-neutral-900 text-white hover:bg-neutral-800 cursor-pointer"
          >
            Retry Search
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3">
            {products.map((product, index) => (
              <ProductCard
                key={product.id}
                id={product.id}
                title={product.title}
                price={product.price}
                discount={product.discount}
                category={product.category}
                image={product.thumbnail_url}
                listId="search_results"
                listName={urlQuery ? `Search: ${urlQuery}` : "Search"}
                index={index}
                priority={index < 5}
              />
            ))}

            {(isLoading || isFetchingNextPage) &&
              Array.from({ length: isLoading ? 10 : 5 }).map((_, i) => (
                <ProductCardSkeleton key={`skeleton-${i}`} />
              ))}
          </div>

          {!isLoading && !isFetching && products.length === 0 && (
            <div className="text-center py-16 text-gray-600 font-general font-medium flex flex-col items-center gap-3">
              <HugeiconsIcon icon={AiSearch02Icon} size={28} />
              <p>No results found for &ldquo;{urlQuery}&rdquo;</p>
              {urlCategory && (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="px-4 py-2 rounded-lg text-xs font-general font-semibold bg-gray-100 hover:bg-gray-200 text-gray-800 cursor-pointer"
                >
                  Clear active filters
                </button>
              )}
            </div>
          )}

          {hasNextPage && !isFetchingNextPage && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => {
                  trackButtonClick({
                    label: "load_more_search",
                    location: "search_results",
                  });
                  fetchNextPage();
                }}
                className="px-5 py-2 rounded-xl text-sm font-general font-medium bg-gray-100 hover:bg-gray-200 text-gray-800 transition-colors cursor-pointer"
              >
                Load more results
              </button>
            </div>
          )}

          <div ref={observerTarget} className="h-4 w-full" />
        </>
      )}
    </div>
  );
}

export default function SearchProductFeed() {
  return (
    <Suspense
      fallback={
        <div className="w-full p-4 sm:p-0">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3">
            {Array.from({ length: 10 }).map((_, i) => (
              <ProductCardSkeleton key={`fallback-${i}`} />
            ))}
          </div>
        </div>
      }
    >
      <SearchFeedContent />
    </Suspense>
  );
}
