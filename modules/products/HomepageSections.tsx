"use client";

import { Fire02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useHomepageSections } from "@/lib/products/hooks";
import type { HomepageSection } from "@/lib/products/types";
import ProductSection, { ProductSectionSkeleton } from "./ProductSection";

export function HomepageSectionsSkeleton() {
  return (
    <div className="w-full">
      <ProductSectionSkeleton count={5} />
    </div>
  );
}

export default function HomepageSections({
  initialSections,
  limit = 10,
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
        title={topSection.section_title}
        icon={<HugeiconsIcon icon={Fire02Icon} size={20} strokeWidth={2} />}
        category={topSection.category}
        sortBy={topSection.sort_by}
        limit={limit}
        destinationHref={topSection.destination_href}
        initialProducts={topSection.products}
        prioritizeFirstImages
      />
    </div>
  );
}
