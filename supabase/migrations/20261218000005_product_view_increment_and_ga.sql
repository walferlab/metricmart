-- Migration: Product view increment RPC (direct client call, zero Next.js API hit) + GA4 client_id column
-- Target project: vhdztucelmbajtxgsfgw

-- 1. Increment public.products.views by 1 for live products only.
--    SECURITY DEFINER allows anon/authenticated visitors to increment views without opening UPDATE RLS on public.products.
CREATE OR REPLACE FUNCTION public.increment_product_view(p_product_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_product_id IS NULL OR length(btrim(p_product_id)) = 0 OR length(p_product_id) > 64 THEN
    RETURN;
  END IF;

  UPDATE public.products
  SET views = COALESCE(views, 0) + 1
  WHERE id = p_product_id
    AND is_live = true;
END;
$$;

REVOKE ALL ON FUNCTION public.increment_product_view(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.increment_product_view(text) TO anon, authenticated, service_role;

-- 2. Store optional anonymous GA4 _ga client_id (never PII) on payment_transactions
--    so server-side Measurement Protocol purchase events tie back to the buyer session.
ALTER TABLE public.payment_transactions
  ADD COLUMN IF NOT EXISTS ga_client_id text;
