"use client";

import { useCallback, useEffect, useMemo, useRef, Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { AiSearch02Icon, Cancel01Icon } from "@hugeicons/core-free-icons";
import ProductCard from "@/components/UI/ProductCard";
import ProductCardSkeleton from "@/components/UI/ProductCardSkeleton";
import Filters from "@/modules/features/Filters";
import { useProductSearchInfinite } from "@/lib/products/hooks";
import { SEARCH_PAGE_SIZE } from "@/lib/products/queries";
import { useProductStorefrontMeta } from "@/lib/storefronts/hooks";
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
    raw === "popular" ||
    raw === "rating"
  ) {
    return raw;
  }
  return "relevance";
}

function SearchFeedContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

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

  const rawProducts = useMemo(
    () => data?.pages.flatMap((page) => page.items) ?? [],
    [data]
  );

  const productIds = useMemo(() => rawProducts.map((p) => p.id), [rawProducts]);
  const { data: storefrontMeta } = useProductStorefrontMeta(productIds);

  const products = useMemo(() => {
    if (urlSort !== "rating" || !storefrontMeta) return rawProducts;
    return [...rawProducts].sort((a, b) => {
      const rA = storefrontMeta[a.id]?.avg_rating ?? 0;
      const rB = storefrontMeta[b.id]?.avg_rating ?? 0;
      if (rB !== rA) return rB - rA;
      return (
        (storefrontMeta[b.id]?.review_count ?? 0) -
        (storefrontMeta[a.id]?.review_count ?? 0)
      );
    });
  }, [rawProducts, storefrontMeta, urlSort]);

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
    <div className="w-full flex flex-col gap-5 px-4 sm:px-6 pb-8">
      <div
        className={`flex flex-row items-center gap-2 min-w-0 ${
          urlQuery || urlCategory ? "justify-between" : "justify-end"
        }`}
      >
        {(urlQuery || urlCategory) && (
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {urlQuery && (
              <p className="text-sm sm:text-base font-semibold tracking-[-0.02em] text-ink-primary truncate">
                Results for &ldquo;{urlQuery}&rdquo;
              </p>
            )}
            {urlCategory && (
              <button
                type="button"
                onClick={() => updateUrlParams({ category: null })}
                aria-label={`Remove ${urlCategory} filter`}
                className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-ink-primary text-white text-xs font-medium cursor-pointer shrink-0"
              >
                <span className="truncate max-w-[120px]">{urlCategory}</span>
                <HugeiconsIcon
                  icon={Cancel01Icon}
                  size={12}
                  strokeWidth={1.6}
                />
              </button>
            )}
          </div>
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
        <div className="py-20 px-4 text-center text-ink-secondary flex flex-col items-center gap-3">
          <HugeiconsIcon
            icon={AiSearch02Icon}
            size={42}
            strokeWidth={1.5}
            className="w-10 h-10 text-[#0071E3]"
          />
          <p className="text-sm font-medium max-w-sm">
            Use the search bar above to find templates, courses, and guides.
          </p>
          <Link
            href="/discover"
            className="h-10 px-6 rounded-full text-sm font-semibold inline-flex items-center bg-apple-blue text-white hover:bg-apple-blue-hover transition-colors"
          >
            Browse products
          </Link>
        </div>
      ) : isError ? (
        <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
          <p className="text-sm font-medium text-apple-red">
            Search is temporarily unavailable.
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="h-10 px-5 rounded-full text-sm font-medium bg-apple-blue text-white hover:bg-apple-blue-hover cursor-pointer transition-colors"
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-5">
            {products.map((product, index) => {
              const meta = storefrontMeta?.[product.id];
              return (
                <ProductCard
                  key={product.id}
                  id={product.id}
                  title={product.title}
                  price={product.price}
                  discount={meta?.discount_percent || product.discount}
                  pricingType={meta?.pricing_type ?? product.pricing_type}
                  suggestedPrice={meta?.suggested_price ?? product.suggested_price}
                  avgRating={meta?.avg_rating ?? product.avg_rating}
                  reviewCount={meta?.review_count ?? product.review_count}
                  category={product.category}
                  image={product.thumbnail_url}
                  storeName={meta?.store_name ?? product.store_name}
                  storeHandle={meta?.store_handle ?? product.store_handle}
                  listId="search_results"
                  listName={urlQuery ? `Search: ${urlQuery}` : "Search"}
                  index={index}
                  priority={index < 5}
                />
              );
            })}

            {(isLoading || isFetchingNextPage) &&
              Array.from({ length: isLoading ? 10 : 5 }).map((_, i) => (
                <ProductCardSkeleton key={`skeleton-${i}`} />
              ))}
          </div>

          {!isLoading && !isFetching && products.length === 0 && (
            <div className="py-20 px-4 text-center text-ink-secondary flex flex-col items-center gap-3">
              <p className="text-sm font-medium text-ink-primary">
                No results for &ldquo;{urlQuery}&rdquo;
              </p>
              {urlCategory && (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="h-10 px-5 rounded-full text-sm font-medium bg-ink-primary text-white hover:bg-[#333336] cursor-pointer transition-colors"
                >
                  Clear filter
                </button>
              )}
            </div>
          )}

          {hasNextPage && !isFetchingNextPage && (
            <div className="flex justify-center pt-4">
              <button
                type="button"
                onClick={() => {
                  trackButtonClick({
                    label: "load_more_search",
                    location: "search_results",
                  });
                  fetchNextPage();
                }}
                className="h-10 px-6 rounded-full text-sm font-medium bg-surface-secondary hover:bg-[#EAEAEF] text-ink-primary transition-colors cursor-pointer"
              >
                Load more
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
        <div className="w-full px-4 sm:px-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-5">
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
