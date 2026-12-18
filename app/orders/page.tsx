import OrdersHistory from "@/modules/orders/OrdersHistory";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Your Orders | Metricmart",
  description: "View your verified orders, Order IDs, and download digital products.",
};

export default function OrdersPage() {
  return <OrdersHistory />;
}
