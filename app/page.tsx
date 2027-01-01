import { Suspense } from "react";
import { Metadata } from "next";
import CategoriesTags from "@/modules/features/CategoriesTags";
import CreatorBanner from "@/modules/features/CreatorBanner";
import FeatureBento from "@/modules/features/FeatureBento";
import MarketplaceBanner from "@/modules/features/MarketplaceBanner";
import MotionReveal from "@/components/UI/MotionReveal";
import HomepageSections, {
  HomepageSectionsSkeleton,
} from "@/modules/products/HomepageSections";
import {
  getCachedHomepageSections,
  getCachedProductCategories,
} from "@/lib/products/server";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Digital templates, courses and guides",
};

async function CategoriesLoader() {
  let categories;
  try {
    categories = await getCachedProductCategories();
  } catch {
    categories = undefined;
  }
  return <CategoriesTags initialCategories={categories} />;
}

async function HomepageSectionsLoader() {
  let sections;
  try {
    sections = await getCachedHomepageSections(8, 0);
  } catch {
    sections = undefined;
  }

  return (
    <HomepageSections
      initialSections={sections?.slice(0, 1)}
      limit={8}
      maxCategories={0}
    />
  );
}

export default function Home() {
  return (
    <main className="w-full flex flex-col">
      {/* 1. Editorial Hero + Coded 3-Panel Visual Stage */}
      <MarketplaceBanner />

      {/* 2. Live Marketplace Preview, Categories, Bento & Creator Closing Callout */}
      <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 pt-16 sm:pt-20 pb-2 flex flex-col gap-16 sm:gap-20">
        <MotionReveal>
          <Suspense fallback={<HomepageSectionsSkeleton />}>
            <HomepageSectionsLoader />
          </Suspense>
        </MotionReveal>

        <MotionReveal delayMs={60}>
          <Suspense fallback={<CategoriesTags />}>
            <CategoriesLoader />
          </Suspense>
        </MotionReveal>

        <MotionReveal delayMs={80}>
          <FeatureBento />
        </MotionReveal>

        <MotionReveal delayMs={80}>
          <CreatorBanner />
        </MotionReveal>
      </div>
    </main>
  );
}
