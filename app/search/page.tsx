import SearchProductFeed from "@/modules/search/SearchFeed";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Search templates, courses and guides",
};

export default function SearchPage() {
  return (
    <div className="w-full">
      <SearchProductFeed />
    </div>
  );
}
