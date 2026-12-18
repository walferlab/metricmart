"use client";

import { useCallback, useEffect, useMemo, useRef, Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import ProductCard from "@/components/UI/ProductCard";
import ProductCardSkeleton from "@/components/UI/ProductCardSkeleton";
import Filters from "@/modules/features/Filters";
import { useCategoryProductsInfinite } from "@/lib/products/hooks";
import { CATEGORY_PAGE_SIZE } from "@/lib/products/queries";
import { trackButtonClick, trackViewItemList } from "@/lib/analytics";
import type { ProductSortOption } from "@/lib/products/types";

function normalizeSortParam(raw: string | null): ProductSortOption {
  if (
    raw === "price_asc" ||
    raw === "price_desc" ||
    raw === "popular" ||
    raw === "newest"
  ) {
    return raw;
  }
  return "newest";
}

function FeedContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const urlCategory =
    searchParams.get("category") || searchParams.get("tag") || null;
  const urlSort = normalizeSortParam(searchParams.get("sort"));

  const updateUrlParams = useCallback(
    (updates: { category?: string | null; sort?: ProductSortOption }) => {
      const next = new URLSearchParams(searchParams.toString());
      next.delete("tag");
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
        if (updates.sort && updates.sort !== "newest") {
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
  } = useCategoryProductsInfinite({
    category: urlCategory,
    sortBy: urlSort,
    limit: CATEGORY_PAGE_SIZE,
  });

  const products = useMemo(
    () => data?.pages.flatMap((page) => page.items) ?? [],
    [data]
  );

  const listId = urlCategory ? `discover_${urlCategory}` : `discover_${urlSort}`;
  const listName = urlCategory ? `Discover: ${urlCategory}` : `Discover (${urlSort})`;

  useEffect(() => {
    if (!products.length) return;
    trackViewItemList({
      listId,
      listName,
      items: products.slice(0, 24).map((product, index) => ({
        item_id: product.id,
        item_name: product.title,
        item_category: product.category ?? undefined,
        price: product.price,
        index,
      })),
    });
  }, [listId, listName, products]);

  const observerTarget = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const target = observerTarget.current;
    if (!target || !hasNextPage) return;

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
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const handleClearFilters = useCallback(() => {
    router.replace(pathname, { scroll: false });
  }, [pathname, router]);

  return (
    <div className="w-full flex flex-col gap-6 p-4 sm:p-0">
      <div className="flex flex-row items-center justify-between gap-2 pb-3 border-b border-gray-200 min-w-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <h1 className="text-base sm:text-xl font-general font-bold tracking-tight text-gray-900 truncate">
            {urlCategory ? (
              <>
                Category:{" "}
                <span className="text-blue-600">&ldquo;{urlCategory}&rdquo;</span>
              </>
            ) : (
              "Discover Products"
            )}
          </h1>
          {isFetching && !isLoading && !isFetchingNextPage && (
            <span className="text-xs font-general font-medium text-gray-400 shrink-0 hidden sm:inline">
              Updating...
            </span>
          )}
        </div>

        <Filters
          mode="listing"
          category={urlCategory}
          sortBy={urlSort}
          onCategoryChange={(nextCat) => {
            trackButtonClick({
              label: `filter_category_${nextCat || "all"}`,
              location: "discover_filters",
            });
            updateUrlParams({ category: nextCat });
          }}
          onSortChange={(nextSort) => {
            trackButtonClick({
              label: `sort_${nextSort}`,
              location: "discover_filters",
            });
            updateUrlParams({ sort: normalizeSortParam(nextSort) });
          }}
        />
      </div>

      {isError ? (
        <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
          <p className="text-sm font-general font-medium text-red-600">
            Could not load products right now. Please try again.
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="px-4 py-2 rounded-lg text-xs font-general font-semibold bg-neutral-900 text-white hover:bg-neutral-800 cursor-pointer"
          >
            Try Again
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
                listId={listId}
                listName={listName}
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
            <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
              <p className="text-gray-600 font-general font-medium">
                No products match your current filters.
              </p>
              <button
                type="button"
                onClick={handleClearFilters}
                className="px-4 py-2 rounded-lg text-xs font-general font-semibold bg-gray-100 hover:bg-gray-200 text-gray-800 cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          )}

          {hasNextPage && !isFetchingNextPage && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => {
                  trackButtonClick({
                    label: "load_more_discover",
                    location: listId,
                  });
                  fetchNextPage();
                }}
                className="px-5 py-2 rounded-xl text-sm font-general font-medium bg-gray-100 hover:bg-gray-200 text-gray-800 transition-colors cursor-pointer"
              >
                Load more products
              </button>
            </div>
          )}

          <div ref={observerTarget} className="h-4 w-full" />
        </>
      )}
    </div>
  );
}

export default function MainProductFeed() {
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
      <FeedContent />
    </Suspense>
  );
}
