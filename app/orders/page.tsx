import OrdersHistory from "@/modules/orders/OrdersHistory";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Your orders",
  description: "View your recent purchases, payment status, and downloads.",
};

export default function OrdersPage() {
  return <OrdersHistory />;
}
