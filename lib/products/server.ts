import { cache } from "react";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import {
  fetchHomepageSections,
  fetchProductCategories,
  fetchProductDetails,
  HOMEPAGE_SECTION_LIMIT,
} from "./queries";
import { enrichProductCards, enrichProductDetail } from "@/lib/storefronts/server";

/**
 * Stateless public Supabase client for cacheable server reads (`next: { revalidate }`).
 * Uses the anon key so PostgreSQL RLS policies remain strictly enforced.
 */
export function createPublicServerClient(revalidateSeconds = 300) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabasePublishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabasePublishableKey) {
    throw new Error("Missing Supabase public environment variables");
  }

  return createSupabaseClient(supabaseUrl, supabasePublishableKey, {
    auth: { persistSession: false },
    global: {
      fetch: (url, options) =>
        fetch(url, {
          ...options,
          next: { revalidate: revalidateSeconds },
        }),
    },
  });
}

export const getCachedHomepageSections = cache(
  async (limit = HOMEPAGE_SECTION_LIMIT, maxCategories = 4) => {
    const client = createPublicServerClient(300);
    const sections = await fetchHomepageSections(client, { limit, maxCategories });
    return Promise.all(
      sections.map(async (section) => ({
        ...section,
        products: await enrichProductCards(section.products),
      }))
    );
  }
);

export const getCachedProductCategories = cache(async () => {
  const client = createPublicServerClient(300);
  return fetchProductCategories(client);
});

/**
 * Deduplicates product detail queries between `generateMetadata` and `ProductPage`
 * within the same server render pass.
 */
export const getCachedProductDetails = cache(async (id: string) => {
  const client = createPublicServerClient(60);
  const detail = await fetchProductDetails(client, id);
  return detail ? enrichProductDetail(detail) : null;
});
