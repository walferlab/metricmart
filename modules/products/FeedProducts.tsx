"use client";

import { useCallback, useEffect, useMemo, useRef, Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import ProductCard from "@/components/UI/ProductCard";
import ProductCardSkeleton from "@/components/UI/ProductCardSkeleton";
import Filters from "@/modules/features/Filters";
import { useCategoryProductsInfinite } from "@/lib/products/hooks";
import { CATEGORY_PAGE_SIZE } from "@/lib/products/queries";
import { useProductStorefrontMeta } from "@/lib/storefronts/hooks";
import { trackButtonClick, trackViewItemList } from "@/lib/analytics";
import type { ProductSortOption } from "@/lib/products/types";

function normalizeSortParam(raw: string | null): ProductSortOption {
  if (
    raw === "price_asc" ||
    raw === "price_desc" ||
    raw === "popular" ||
    raw === "rating" ||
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
      const cA = storefrontMeta[a.id]?.review_count ?? 0;
      const cB = storefrontMeta[b.id]?.review_count ?? 0;
      return cB - cA;
    });
  }, [rawProducts, storefrontMeta, urlSort]);

  const listId = urlCategory ? `discover_${urlCategory}` : `discover_${urlSort}`;
  const listName = urlCategory
    ? `Discover: ${urlCategory}`
    : `Discover (${urlSort})`;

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
    <div className="w-full flex flex-col gap-5 px-4 sm:px-6 pb-8">
      {/* Compact inline pill toolbar — zero repeated "Discover Products" heading */}
      <div
        className={`flex flex-row items-center gap-2 min-w-0 ${
          urlCategory ? "justify-between" : "justify-end"
        }`}
      >
        {urlCategory && (
          <button
            type="button"
            onClick={() => updateUrlParams({ category: null })}
            aria-label={`Remove ${urlCategory} filter`}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-ink-primary text-white text-xs font-medium cursor-pointer hover:bg-[#333336] transition-colors max-w-[65%]"
          >
            <span className="truncate">{urlCategory}</span>
            <HugeiconsIcon
              icon={Cancel01Icon}
              size={13}
              strokeWidth={1.6}
              className="shrink-0"
            />
          </button>
        )}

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
          <p className="text-sm font-medium text-apple-red">
            Could not load products right now.
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="h-10 px-5 rounded-full text-sm font-medium bg-apple-blue text-white hover:bg-apple-blue-hover transition-colors cursor-pointer"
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
                  listId={listId}
                  listName={listName}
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
            <div className="py-20 px-4 flex flex-col items-center justify-center gap-3 text-center">
              <p className="text-sm font-medium text-ink-secondary">
                No products match your current filter.
              </p>
              <button
                type="button"
                onClick={handleClearFilters}
                className="h-10 px-5 rounded-full text-sm font-medium bg-ink-primary hover:bg-[#333336] text-white cursor-pointer transition-colors"
              >
                Show all products
              </button>
            </div>
          )}

          {hasNextPage && !isFetchingNextPage && (
            <div className="flex justify-center pt-4">
              <button
                type="button"
                onClick={() => {
                  trackButtonClick({
                    label: "load_more_discover",
                    location: listId,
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

export default function MainProductFeed() {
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
      <FeedContent />
    </Suspense>
  );
}
