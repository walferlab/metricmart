"use client";

import { useEffect, useMemo, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import ProductCard from "@/components/UI/ProductCard";
import ProductCardSkeleton from "@/components/UI/ProductCardSkeleton";
import { useProductSection } from "@/lib/products/hooks";
import { trackButtonClick, trackViewItemList } from "@/lib/analytics";
import type { ProductCardItem, ProductSortOption } from "@/lib/products/types";

export interface ProductSectionProps {
  title: string;
  icon?: ReactNode;
  category?: string | null;
  sortBy?: ProductSortOption;
  limit?: number;
  destinationHref: string;
  initialProducts?: ProductCardItem[];
  prioritizeFirstImages?: boolean;
  columns?: 4 | 5;
  showViewAllArrow?: boolean;
}

export function ProductSectionSkeleton({
  count = 5,
  columns = 5,
}: {
  count?: number;
  columns?: 4 | 5;
}) {
  const gridClass =
    columns === 4
      ? "grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5 sm:gap-6 w-full"
      : "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-5 w-full";
  return (
    <section className="w-full" aria-busy="true">
      <div className="flex items-center justify-between mb-5">
        <div className="h-7 w-48 bg-surface-secondary rounded-full animate-pulse" />
        <div className="h-9 w-24 bg-surface-secondary rounded-full animate-pulse" />
      </div>
      <div className={gridClass}>
        {Array.from({ length: count }).map((_, index) => (
          <ProductCardSkeleton key={index} />
        ))}
      </div>
    </section>
  );
}

export default function ProductSection({
  title,
  icon,
  category = null,
  sortBy = "newest",
  limit = 10,
  destinationHref,
  initialProducts,
  prioritizeFirstImages = false,
  columns = 5,
  showViewAllArrow = false,
}: ProductSectionProps) {
  const hasPreloaded = initialProducts !== undefined;

  const { data, isLoading, isError } = useProductSection({
    category,
    sortBy,
    limit,
    enabled: !hasPreloaded,
  });

  const products = useMemo(
    () => initialProducts ?? data ?? [],
    [initialProducts, data]
  );
  const listId = category ? `home_category_${category}` : `home_${sortBy}`;

  useEffect(() => {
    if (!products.length) return;
    trackViewItemList({
      listId,
      listName: title,
      items: products.map((product, index) => ({
        item_id: product.id,
        item_name: product.title,
        item_category: product.category ?? undefined,
        price: product.price,
        index,
      })),
    });
  }, [listId, title, products]);

  if (!hasPreloaded && isLoading) {
    return (
      <ProductSectionSkeleton
        count={Math.min(limit, columns)}
        columns={columns}
      />
    );
  }

  if (isError || products.length === 0) {
    return null;
  }

  const gridClass =
    columns === 4
      ? "grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5 sm:gap-6 w-full"
      : "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-5 w-full";

  return (
    <section className="w-full">
      <div className="flex items-center justify-between gap-4 mb-6">
        <h2
          className={`flex flex-row items-center gap-2 text-ink-primary font-bold truncate ${
            columns === 4
              ? "text-2xl sm:text-3xl tracking-tight"
              : "text-xl sm:text-2xl tracking-[-0.03em]"
          }`}
        >
          {icon}
          <span className="truncate">{title}</span>
        </h2>

        <Link
          href={destinationHref}
          onClick={() =>
            trackButtonClick({
              label: "section_view_all",
              location: listId,
              destination: destinationHref,
            })
          }
          className="h-9 px-4 rounded-full bg-surface-secondary hover:bg-[#EAEAEF] text-xs font-semibold text-ink-primary inline-flex items-center gap-1 transition-colors shrink-0 whitespace-nowrap"
        >
          <span>View all</span>
          {showViewAllArrow && (
            <HugeiconsIcon
              icon={ArrowRight01Icon}
              size={14}
              strokeWidth={1.8}
            />
          )}
        </Link>
      </div>

      <div className={gridClass}>
        {products.map((product, index) => (
          <ProductCard
            key={product.id}
            id={product.id}
            title={product.title}
            price={product.price}
            discount={product.discount}
            pricingType={product.pricing_type}
            suggestedPrice={product.suggested_price}
            avgRating={product.avg_rating}
            reviewCount={product.review_count}
            category={product.category}
            image={product.thumbnail_url}
            storeName={product.store_name}
            storeHandle={product.store_handle}
            listId={listId}
            listName={title}
            index={index}
            priority={prioritizeFirstImages && index < columns}
          />
        ))}
      </div>
    </section>
  );
}
