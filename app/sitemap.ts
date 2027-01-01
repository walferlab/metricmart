import type { MetadataRoute } from "next";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

const BASE_URL = "https://metricmart.in";
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${BASE_URL}`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${BASE_URL}/discover`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${BASE_URL}/help`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.5,
    },
  ];

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseKey =
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !supabaseKey) {
    return staticRoutes;
  }

  try {
    const client = createSupabaseClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const [{ data: products }, { data: stores }] = await Promise.all([
      client
        .from("products")
        .select("id, created_at")
        .eq("is_live", true)
        .limit(1000),
      client
        .from("storefront_profiles")
        .select("store_handle, updated_at")
        .not("store_handle", "is", null)
        .limit(500),
    ]);

    const productRoutes: MetadataRoute.Sitemap = (products ?? []).map((p) => ({
      url: `${BASE_URL}/a/${encodeURIComponent(String(p.id))}`,
      lastModified: p.created_at ? new Date(String(p.created_at)) : new Date(),
      changeFrequency: "weekly",
      priority: 0.8,
    }));

    const storeRoutes: MetadataRoute.Sitemap = (stores ?? [])
      .filter(
        (s) => typeof s.store_handle === "string" && s.store_handle.trim()
      )
      .map((s) => ({
        url: `${BASE_URL}/@${encodeURIComponent(String(s.store_handle).trim().toLowerCase())}`,
        lastModified: s.updated_at ? new Date(String(s.updated_at)) : new Date(),
        changeFrequency: "weekly",
        priority: 0.7,
      }));

    return [...staticRoutes, ...productRoutes, ...storeRoutes];
  } catch {
    return staticRoutes;
  }
}
