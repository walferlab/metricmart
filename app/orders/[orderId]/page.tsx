import OrderDownloadView from "@/components/Orders/OrderDownloadView";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Order ready to download",
  description: "Download your digital product and manage your order on Metricmart.",
};

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await params;
  return <OrderDownloadView orderId={orderId} />;
}
