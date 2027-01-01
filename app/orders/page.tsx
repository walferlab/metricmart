import OrdersHistory from "@/modules/orders/OrdersHistory";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Orders & Downloads Library",
  description:
    "Access your confirmed purchases, free claims, payment receipts, and permanent file downloads on Metricmart.",
  robots: { index: false, follow: false },
};

export default function OrdersPage() {
  return <OrdersHistory />;
}
