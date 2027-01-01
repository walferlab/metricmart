import HelpPage from "./HelpPage";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Help Center & Customer Support",
  description:
    "Get fast answers about purchases, free downloads, Cashfree payments, and creator storefronts on Metricmart.",
  alternates: {
    canonical: "https://metricmart.in/help",
  },
};

export default function Page() {
  return (
    <HelpPage />
  )
}