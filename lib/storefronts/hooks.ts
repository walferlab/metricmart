"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ProductPricingType } from "@/lib/products/types";

export interface StorefrontCardMeta {
  store_name: string;
  store_handle: string | null;
  pricing_type: ProductPricingType;
  suggested_price: number | null;
  discount_percent: number;
  avg_rating: number | null;
  review_count: number;
}

export function useProductStorefrontMeta(productIds: string[]) {
  const key = useMemo(
    () =>
      Array.from(new Set(productIds.filter(Boolean)))
        .sort()
        .slice(0, 50)
        .join(","),
    [productIds]
  );

  return useQuery({
    queryKey: ["storefront-meta", key],
    enabled: key.length > 0,
    staleTime: 5 * 60_000,
    gcTime: 20 * 60_000,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }): Promise<Record<string, StorefrontCardMeta>> => {
      const res = await fetch(`/api/storefronts?ids=${encodeURIComponent(key)}`, {
        signal,
      });
      if (!res.ok) return {};
      return (await res.json()) as Record<string, StorefrontCardMeta>;
    },
  });
}
