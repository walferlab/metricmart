"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/SupabaseClient";

let browserClient: SupabaseClient | null = null;

/**
 * Returns a shared browser Supabase client instance so hooks and components
 * never instantiate duplicate Supabase clients.
 */
export function getBrowserSupabaseClient(): SupabaseClient {
  if (!browserClient) {
    browserClient = createClient();
  }
  return browserClient;
}
