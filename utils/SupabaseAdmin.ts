// SERVER-ONLY — never import in client components.
// Uses Supabase's Secret Key (sb_secret_...) or legacy service_role key to bypass RLS
// strictly in trusted server API routes (payment webhooks, order fulfillment, private downloads).

import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.NEXT_SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !secretKey) {
    throw new Error(
      "Missing Supabase server credentials (NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY)"
    );
  }

  return createSupabaseClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
