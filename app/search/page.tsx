import SearchProductFeed from "@/modules/search/SearchFeed";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Search Digital Products & Creator Assets",
  description:
    "Search templates, guides, courses, and downloadable digital assets across verified creator storefronts on Metricmart.",
  alternates: {
    canonical: "https://metricmart.in/search",
  },
};

export default function SearchPage() {
  return (
    <div className="w-full">
      <SearchProductFeed />
    </div>
  );
}
