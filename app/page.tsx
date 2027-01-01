import { Suspense } from "react";
import { Metadata } from "next";
import CategoriesTags from "@/modules/features/CategoriesTags";
import CreatorBanner from "@/modules/features/CreatorBanner";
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
  title: {
    absolute: "Digital Products Marketplace | Metricmart",
  },
  description:
    "Explore verified templates, courses, study notes, and creator packs on Metricmart. Instant UPI checkout, saved downloads, and automated Instagram DM storefronts.",
  alternates: {
    canonical: "https://metricmart.in",
  },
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
      {/* 1. Hero + 3 Custom Mockup Visual Cards */}
      <MarketplaceBanner />

      {/* 2. Trending Products (live catalog on crisp white) */}
      <section className="w-full bg-white py-16 sm:py-20">
        <div className="max-w-6xl mx-auto w-full px-4 sm:px-6">
          <MotionReveal>
            <Suspense fallback={<HomepageSectionsSkeleton />}>
              <HomepageSectionsLoader />
            </Suspense>
          </MotionReveal>
        </div>
      </section>

      {/* 3. Browse by Category (subtle #F8FAFC band with pure white rounded-2xl tiles) */}
      <section className="w-full bg-[#F8FAFC] border-y border-black/[0.06] py-16 sm:py-20">
        <div className="max-w-6xl mx-auto w-full px-4 sm:px-6">
          <MotionReveal delayMs={60}>
            <Suspense fallback={<CategoriesTags />}>
              <CategoriesLoader />
            </Suspense>
          </MotionReveal>
        </div>
      </section>

      {/* 4. Compact Dark Creator Banner */}
      <div className="w-full bg-white px-4 sm:px-6 pt-16 sm:pt-20 pb-2">
        <MotionReveal delayMs={80}>
          <CreatorBanner />
        </MotionReveal>
      </div>
    </main>
  );
}
