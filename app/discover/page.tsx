import MainProductFeed from "@/modules/products/FeedProducts";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Discover Products | Metricmart",
  description: "Discover digital templates, courses, notes, and guides on Metricmart.",
};

export default function DiscoverPage() {
  return (
    <div className="w-full">
      <MainProductFeed />
    </div>
  );
}
