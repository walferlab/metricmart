import MainProductFeed from "@/modules/products/FeedProducts";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Discover Digital Products, Templates & Courses",
  description:
    "Browse verified digital templates, Notion systems, online courses, study guides, and creator toolkits with instant download on Metricmart.",
  alternates: {
    canonical: "https://metricmart.in/discover",
  },
};

export default function DiscoverPage() {
  return (
    <div className="w-full">
      <MainProductFeed />
    </div>
  );
}
