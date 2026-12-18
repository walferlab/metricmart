// Server-only GA4 Measurement Protocol helper (never import in client components)

export async function sendServerPurchaseToGa4(params: {
  orderId: string;
  gaClientId?: string | null;
  productId: string;
  productTitle: string;
  category?: string | null;
  value: number;
  couponCode?: string | null;
}): Promise<void> {
  const measurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim();
  const apiSecret = process.env.GA_API_SECRET?.trim();
  const isDebug = process.env.NEXT_PUBLIC_GA_DEBUG === "true";

  if (!measurementId || !apiSecret) return;
  if (process.env.NODE_ENV !== "production" && !isDebug) return;

  const clientId =
    params.gaClientId && /^\d+\.\d+$/.test(params.gaClientId)
      ? params.gaClientId
      : `${Math.floor(Date.now() / 1000)}.${Math.floor(100000 + Math.random() * 899999)}`;

  const endpoint = `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(
    measurementId
  )}&api_secret=${encodeURIComponent(apiSecret)}`;

  try {
    await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: clientId,
        non_personalized_ads: true,
        events: [
          {
            name: "purchase",
            params: {
              transaction_id: params.orderId,
              value: Number(params.value) || 0,
              tax: 0,
              shipping: 0,
              currency: "INR",
              ...(params.couponCode ? { coupon: params.couponCode } : {}),
              ...(isDebug ? { debug_mode: true } : {}),
              items: [
                {
                  item_id: params.productId,
                  item_name: params.productTitle || "Digital Product",
                  ...(params.category ? { item_category: params.category } : {}),
                  item_brand: "Metricmart",
                  price: Number(params.value) || 0,
                  quantity: 1,
                  currency: "INR",
                },
              ],
            },
          },
        ],
      }),
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    // Never fail webhook or order fulfillment on analytics telemetry errors
  }
}
