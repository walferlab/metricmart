"use client";

import { useHomepageSections } from "@/lib/products/hooks";
import type { HomepageSection } from "@/lib/products/types";
import ProductSection, { ProductSectionSkeleton } from "./ProductSection";

export function HomepageSectionsSkeleton() {
  return (
    <div className="w-full">
      <ProductSectionSkeleton count={4} columns={4} />
    </div>
  );
}

export default function HomepageSections({
  initialSections,
  limit = 8,
  maxCategories = 0,
}: {
  initialSections?: HomepageSection[];
  limit?: number;
  maxCategories?: number;
}) {
  const { data: sections, isLoading, isError } = useHomepageSections({
    limit,
    maxCategories,
    initialData: initialSections,
  });

  if (isLoading && !sections) {
    return <HomepageSectionsSkeleton />;
  }

  const topSection = sections?.[0];
  if (isError || !topSection) {
    return null;
  }

  return (
    <div className="w-full">
      <ProductSection
        title="Trending Products"
        category={topSection.category}
        sortBy={topSection.sort_by}
        limit={limit}
        destinationHref="/discover"
        initialProducts={topSection.products}
        prioritizeFirstImages
        columns={4}
        showViewAllArrow
      />
    </div>
  );
}
