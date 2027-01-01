-- Idempotent migration for MetricMart (project: vhdztucelmbajtxgsfgw)
-- Separates discovery stats, verified-buyer reviews, free product orders,
-- free-download audit events, and non-PII storefront profiles.
-- Privacy guarantee: direct public reads of order_id on product_reviews are blocked;
-- public queries read only the anonymized public_product_reviews view ("Verified Buyer").
-- Never drops existing tables, columns, or data. Never uses DROP CASCADE.

-- 1. Completed Free Product Orders (enables /orders history & verified reviews for free items)
CREATE TABLE IF NOT EXISTS public.free_orders (
  id text PRIMARY KEY,
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  claim_token_hash text NOT NULL,
  ip_hash text NOT NULL,
  user_agent_hash text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS free_orders_product_created_idx
  ON public.free_orders (product_id, created_at DESC);

CREATE INDEX IF NOT EXISTS free_orders_ip_created_idx
  ON public.free_orders (ip_hash, created_at DESC);

ALTER TABLE public.free_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.free_orders FROM anon, authenticated;

-- 2. Verified-Buyer Product Reviews (strictly purchase/claim-gated & anonymized)
CREATE TABLE IF NOT EXISTS public.product_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  order_id text NOT NULL,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title text NULL CHECK (title IS NULL OR char_length(title) <= 80),
  comment text NOT NULL CHECK (char_length(trim(comment)) BETWEEN 10 AND 800),
  reviewer_display text NOT NULL DEFAULT 'Verified Buyer',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_reviews_order_product_unique UNIQUE (order_id, product_id)
);

-- Upgrade path if an older draft of product_reviews existed locally/remotely
ALTER TABLE public.product_reviews ADD COLUMN IF NOT EXISTS order_id text;
ALTER TABLE public.product_reviews ADD COLUMN IF NOT EXISTS reviewer_display text NOT NULL DEFAULT 'Verified Buyer';
ALTER TABLE public.product_reviews ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS product_reviews_product_created_idx
  ON public.product_reviews (product_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS product_reviews_order_product_uidx
  ON public.product_reviews (order_id, product_id)
  WHERE order_id IS NOT NULL;

-- Lock raw table away from anon/authenticated so order_id can never be queried publicly.
ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public can read visible product reviews" ON public.product_reviews;
REVOKE ALL ON public.product_reviews FROM anon, authenticated;

-- Public-safe anonymized view (zero order_id, zero name, zero email, zero phone, zero payment ref)
CREATE OR REPLACE VIEW public.public_product_reviews AS
SELECT
  id,
  product_id,
  rating,
  title,
  comment,
  reviewer_display,
  created_at,
  updated_at
FROM public.product_reviews;

GRANT SELECT ON public.public_product_reviews TO anon, authenticated, service_role;

-- 3. Pre-Aggregated Product Discovery Stats (fast ratings on cards & Top Rated sorting)
CREATE TABLE IF NOT EXISTS public.product_discovery_stats (
  product_id text PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  avg_rating numeric(3,2) NULL CHECK (avg_rating IS NULL OR (avg_rating >= 1 AND avg_rating <= 5)),
  review_count integer NOT NULL DEFAULT 0 CHECK (review_count >= 0),
  completed_orders integer NOT NULL DEFAULT 0 CHECK (completed_orders >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Optional synced rating columns on public.products for fast single-table sorting
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS avg_rating numeric(3,2) NULL;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS review_count integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS product_discovery_stats_rating_idx
  ON public.product_discovery_stats (avg_rating DESC NULLS LAST, review_count DESC);

CREATE INDEX IF NOT EXISTS products_top_rated_live_idx
  ON public.products (avg_rating DESC NULLS LAST, review_count DESC, created_at DESC)
  WHERE is_live = true;

ALTER TABLE public.product_discovery_stats ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public can read product discovery stats" ON public.product_discovery_stats;
CREATE POLICY "Public can read product discovery stats"
  ON public.product_discovery_stats
  FOR SELECT
  TO anon, authenticated
  USING (true);
REVOKE INSERT, UPDATE, DELETE ON public.product_discovery_stats FROM anon, authenticated;

-- Trigger keeps both product_discovery_stats and products.(avg_rating, review_count) synced
CREATE OR REPLACE FUNCTION public.refresh_product_review_stats()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product_id text;
  v_count integer;
  v_avg numeric(3,2);
BEGIN
  v_product_id := COALESCE(NEW.product_id, OLD.product_id);

  SELECT
    COUNT(*)::integer,
    CASE WHEN COUNT(*) > 0 THEN ROUND(AVG(rating)::numeric, 2) ELSE NULL END
  INTO v_count, v_avg
  FROM public.product_reviews
  WHERE product_id = v_product_id;

  INSERT INTO public.product_discovery_stats (product_id, avg_rating, review_count, updated_at)
  VALUES (v_product_id, v_avg, v_count, now())
  ON CONFLICT (product_id) DO UPDATE
    SET avg_rating = EXCLUDED.avg_rating,
        review_count = EXCLUDED.review_count,
        updated_at = now();

  UPDATE public.products
  SET avg_rating = v_avg,
      review_count = v_count
  WHERE id = v_product_id;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_refresh_product_review_stats ON public.product_reviews;
CREATE TRIGGER trg_refresh_product_review_stats
  AFTER INSERT OR UPDATE OR DELETE ON public.product_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.refresh_product_review_stats();

-- 4. Anonymized Free-Download Audit Log (strictly server-only)
CREATE TABLE IF NOT EXISTS public.free_download_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  ip_hash text NOT NULL,
  user_agent_hash text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS free_download_events_ip_created_idx
  ON public.free_download_events (ip_hash, created_at DESC);

CREATE INDEX IF NOT EXISTS free_download_events_product_created_idx
  ON public.free_download_events (product_id, created_at DESC);

ALTER TABLE public.free_download_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.free_download_events FROM anon, authenticated;

-- 5. Public Non-PII Storefront Projection
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'sellers'
  ) THEN
    EXECUTE $sql$
      CREATE TABLE IF NOT EXISTS public.storefront_profiles (
        seller_id uuid PRIMARY KEY REFERENCES public.sellers(id) ON DELETE CASCADE,
        store_name text NOT NULL,
        store_handle text NULL,
        bio text NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      );
    $sql$;

    EXECUTE $sql$
      CREATE UNIQUE INDEX IF NOT EXISTS storefront_profiles_handle_lower_idx
        ON public.storefront_profiles (LOWER(store_handle))
        WHERE store_handle IS NOT NULL AND trim(store_handle) <> '';
    $sql$;

    EXECUTE 'ALTER TABLE public.storefront_profiles ENABLE ROW LEVEL SECURITY;';
    EXECUTE 'DROP POLICY IF EXISTS "Public can read storefront profiles" ON public.storefront_profiles;';
    EXECUTE 'CREATE POLICY "Public can read storefront profiles" ON public.storefront_profiles FOR SELECT TO anon, authenticated USING (true);';
    EXECUTE 'REVOKE INSERT, UPDATE, DELETE ON public.storefront_profiles FROM anon, authenticated;';

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'sellers' AND column_name = 'store_handle'
    ) THEN
      INSERT INTO public.storefront_profiles (seller_id, store_name, store_handle, bio, updated_at)
      SELECT
        id,
        COALESCE(NULLIF(trim(full_name), ''), 'Creator Store'),
        NULLIF(lower(trim(store_handle)), ''),
        NULLIF(trim(bio), ''),
        now()
      FROM public.sellers
      ON CONFLICT (seller_id) DO UPDATE
        SET store_name = EXCLUDED.store_name,
            store_handle = EXCLUDED.store_handle,
            bio = EXCLUDED.bio,
            updated_at = now();
    END IF;
  END IF;
END $$;

-- 6. Discovery Performance Indexes on public.products
CREATE INDEX IF NOT EXISTS products_is_live_created_at_idx
  ON public.products (is_live, created_at DESC)
  WHERE is_live = true;

CREATE INDEX IF NOT EXISTS products_is_live_views_idx
  ON public.products (is_live, views DESC)
  WHERE is_live = true;

CREATE INDEX IF NOT EXISTS products_category_is_live_created_idx
  ON public.products (lower(category), created_at DESC)
  WHERE is_live = true AND category IS NOT NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'pricing_type'
  ) THEN
    CREATE INDEX IF NOT EXISTS products_pricing_type_is_live_idx
      ON public.products (pricing_type, is_live)
      WHERE is_live = true;
  END IF;
END $$;
