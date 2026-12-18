import { Suspense } from "react";
import { Metadata } from "next";
import CategoriesTags from "@/modules/features/CategoriesTags";
import MarketplaceBanner from "@/modules/features/MarketplaceBanner";
import HomepageSections, {
  HomepageSectionsSkeleton,
} from "@/modules/products/HomepageSections";
import {
  getCachedHomepageSections,
  getCachedProductCategories,
} from "@/lib/products/server";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Discover templates, courses and guides",
};

async function CategoriesLoader() {
  let categories;
  try {
    categories = await getCachedProductCategories();
  } catch (err) {
    console.error("Failed to preload categories:", err);
  }
  return <CategoriesTags initialCategories={categories} />;
}

async function HomepageSectionsLoader() {
  let sections;
  try {
    sections = await getCachedHomepageSections(10, 0);
  } catch (err) {
    console.error("Failed to preload homepage sections:", err);
  }

  return (
    <HomepageSections
      initialSections={sections?.slice(0, 1)}
      limit={10}
      maxCategories={0}
    />
  );
}

export default function Home() {
  return (
    <div className="p-4">
      <main className="flex flex-col gap-8">
        <MarketplaceBanner />

        <Suspense fallback={<CategoriesTags />}>
          <CategoriesLoader />
        </Suspense>

        <Suspense fallback={<HomepageSectionsSkeleton />}>
          <HomepageSectionsLoader />
        </Suspense>
      </main>
    </div>
  );
}
