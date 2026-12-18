"use client";

import { useEffect, useMemo, type ReactNode } from "react";
import Link from "next/link";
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
}

export function ProductSectionSkeleton({ count = 5 }: { count?: number }) {
  return (
    <section className="w-full" aria-busy="true">
      <div className="flex items-center justify-between mb-4">
        <div className="h-6 w-44 bg-gray-200 rounded-md animate-pulse" />
        <div className="h-4 w-16 bg-gray-200 rounded-md animate-pulse" />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3 w-full">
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
    return <ProductSectionSkeleton count={Math.min(limit, 5)} />;
  }

  if (isError || products.length === 0) {
    return null;
  }

  return (
    <section className="w-full">
      <div className="flex items-center justify-between gap-4 mb-4">
        <h2 className="flex flex-row items-center gap-1.5 text-lg text-zinc-800 font-general font-bold tracking-tight truncate">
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
          className="text-sm font-general font-medium text-blue-600 hover:text-blue-700 hover:underline underline-offset-2 shrink-0"
        >
          View all
        </Link>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3 w-full">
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
            listName={title}
            index={index}
            priority={prioritizeFirstImages && index < 5}
          />
        ))}
      </div>
    </section>
  );
}
