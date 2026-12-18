"use client";

import { useEffect } from "react";
import { createClient } from "@/utils/SupabaseClient";
import { trackViewItem } from "@/lib/analytics";

interface ProductViewTrackerProps {
  productId: string;
  title: string;
  category?: string | null;
  price: number;
  discount?: number;
}

/**
 * 1. Emits GA4 `view_item` cleanly on mount.
 * 2. Increments `public.products.views` by +1 directly via Supabase RPC
 *    (no Next.js server API hit) once per product per browser session.
 */
export default function ProductViewTracker({
  productId,
  title,
  category,
  price,
  discount = 0,
}: ProductViewTrackerProps) {
  useEffect(() => {
    if (!productId) return;

    const effectivePrice =
      discount > 0 ? Math.max(0, Math.round((price - (price * discount) / 100) * 100) / 100) : price;

    trackViewItem({
      value: effectivePrice,
      item: {
        item_id: productId,
        item_name: title,
        item_category: category ?? undefined,
        item_brand: "Metricmart",
        price: effectivePrice,
        discount: discount > 0 ? Math.round((price - effectivePrice) * 100) / 100 : undefined,
        quantity: 1,
      },
    });

    const storageKey = `mm_viewed_${productId}`;
    try {
      if (window.sessionStorage.getItem(storageKey) === "1") {
        return;
      }
      window.sessionStorage.setItem(storageKey, "1");
    } catch {
      // Proceed even if storage is unavailable
    }

    let cancelled = false;
    const incrementView = () => {
      if (cancelled) return;
      const supabase = createClient();
      void Promise.resolve(
        supabase.rpc("increment_product_view", { p_product_id: productId })
      ).catch(() => {
        try {
          window.sessionStorage.removeItem(storageKey);
        } catch {
          // Ignore
        }
      });
    };

    const timer = window.setTimeout(incrementView, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [productId, title, category, price, discount]);

  return null;
}
