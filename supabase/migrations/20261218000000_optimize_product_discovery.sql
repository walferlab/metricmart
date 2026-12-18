-- Phase 5 & Phase 8: Product Discovery, Search & Indexing Optimization
-- Preserves existing table structure, columns, RLS policies, and HNSW embedding index.
-- All RPC functions are SECURITY INVOKER so existing RLS policies are strictly enforced.

-- 1. Enable pg_trgm for partial & typo-tolerant title matching
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

-- 2. Upgrade generated fts column to weighted tsvector (PostgreSQL 17+)
--    A = title (highest priority), B = category, C = description
ALTER TABLE public.products
  ALTER COLUMN fts SET EXPRESSION AS (
    setweight(to_tsvector('english'::regconfig, COALESCE(title, '')), 'A') ||
    setweight(to_tsvector('english'::regconfig, COALESCE(category, '')), 'B') ||
    setweight(to_tsvector('english'::regconfig, COALESCE(description, '')), 'C')
  );

-- 3. Partial indexes tailored to published (is_live = true) storefront queries
--    Existing preserved indexes:
--      - products_pkey (id)
--      - products_embedding_idx (HNSW)
--      - products_fts_idx (GIN on fts)
--      - products_seller_id_is_live_idx (seller_id, is_live)

CREATE INDEX IF NOT EXISTS products_live_created_at_id_idx
  ON public.products (created_at DESC, id DESC)
  WHERE is_live = true;

CREATE INDEX IF NOT EXISTS products_live_category_created_at_id_idx
  ON public.products (LOWER(category), created_at DESC, id DESC)
  WHERE is_live = true;

CREATE INDEX IF NOT EXISTS products_live_price_id_idx
  ON public.products (price ASC, id ASC)
  WHERE is_live = true;

CREATE INDEX IF NOT EXISTS products_live_views_created_at_id_idx
  ON public.products (COALESCE(views, 0) DESC, created_at DESC, id DESC)
  WHERE is_live = true;

CREATE INDEX IF NOT EXISTS products_live_title_trgm_idx
  ON public.products USING gin (title extensions.gin_trgm_ops)
  WHERE is_live = true;

-- 4. Batched Homepage Sections RPC (single round-trip, card fields only)
CREATE OR REPLACE FUNCTION public.get_homepage_sections(
  p_limit integer DEFAULT 10,
  p_max_categories integer DEFAULT 4
)
RETURNS TABLE (
  section_key text,
  section_title text,
  category text,
  sort_by text,
  products jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
DECLARE
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 10), 1), 24);
  v_max_cats integer := LEAST(GREATEST(COALESCE(p_max_categories, 4), 0), 12);
  v_cat record;
  v_items jsonb;
BEGIN
  -- Section 1: Trending / Popular Products
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', t.id,
        'title', t.title,
        'category', t.category,
        'price', t.price,
        'discount', t.discount,
        'thumbnail_url', t.thumbnail_url,
        'created_at', t.created_at
      )
      ORDER BY t.sort_views DESC, t.created_at DESC, t.id DESC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM (
    SELECT
      p.id,
      p.title,
      p.category,
      p.price,
      p.discount,
      p.image_urls->>0 AS thumbnail_url,
      p.created_at,
      COALESCE(p.views, 0) AS sort_views
    FROM public.products p
    WHERE p.is_live = true
    ORDER BY COALESCE(p.views, 0) DESC, p.created_at DESC, p.id DESC
    LIMIT v_limit
  ) t;

  IF jsonb_array_length(v_items) > 0 THEN
    section_key := 'trending';
    section_title := 'Trending Products';
    category := NULL;
    sort_by := 'popular';
    products := v_items;
    RETURN NEXT;
  END IF;

  -- Section 2: New Arrivals
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', t.id,
        'title', t.title,
        'category', t.category,
        'price', t.price,
        'discount', t.discount,
        'thumbnail_url', t.thumbnail_url,
        'created_at', t.created_at
      )
      ORDER BY t.created_at DESC, t.id DESC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM (
    SELECT
      p.id,
      p.title,
      p.category,
      p.price,
      p.discount,
      p.image_urls->>0 AS thumbnail_url,
      p.created_at
    FROM public.products p
    WHERE p.is_live = true
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT v_limit
  ) t;

  IF jsonb_array_length(v_items) > 0 THEN
    section_key := 'newest';
    section_title := 'New Arrivals';
    category := NULL;
    sort_by := 'newest';
    products := v_items;
    RETURN NEXT;
  END IF;

  -- Section 3+: Top Active Categories
  FOR v_cat IN
    SELECT
      MIN(p.category) AS display_category,
      LOWER(p.category) AS norm_category,
      COUNT(*) AS cnt,
      MAX(p.created_at) AS latest_at
    FROM public.products p
    WHERE p.is_live = true
      AND p.category IS NOT NULL
      AND btrim(p.category) <> ''
    GROUP BY LOWER(p.category)
    ORDER BY COUNT(*) DESC, MAX(p.created_at) DESC
    LIMIT v_max_cats
  LOOP
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', t.id,
          'title', t.title,
          'category', t.category,
          'price', t.price,
          'discount', t.discount,
          'thumbnail_url', t.thumbnail_url,
          'created_at', t.created_at
        )
        ORDER BY t.created_at DESC, t.id DESC
      ),
      '[]'::jsonb
    )
    INTO v_items
    FROM (
      SELECT
        p.id,
        p.title,
        p.category,
        p.price,
        p.discount,
        p.image_urls->>0 AS thumbnail_url,
        p.created_at
      FROM public.products p
      WHERE p.is_live = true
        AND LOWER(p.category) = v_cat.norm_category
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT v_limit
    ) t;

    IF jsonb_array_length(v_items) > 0 THEN
      section_key := 'category:' || v_cat.norm_category;
      section_title := v_cat.display_category;
      category := v_cat.display_category;
      sort_by := 'newest';
      products := v_items;
      RETURN NEXT;
    END IF;
  END LOOP;
END;
$$;

-- 5. Category / Filtered Product Listing RPC with Keyset (Cursor) Pagination
CREATE OR REPLACE FUNCTION public.list_products(
  p_category text DEFAULT NULL,
  p_min_price numeric DEFAULT NULL,
  p_max_price numeric DEFAULT NULL,
  p_sort_by text DEFAULT 'newest',
  p_limit integer DEFAULT 24,
  p_cursor_created_at timestamptz DEFAULT NULL,
  p_cursor_price numeric DEFAULT NULL,
  p_cursor_views integer DEFAULT NULL,
  p_cursor_id text DEFAULT NULL
)
RETURNS TABLE (
  id text,
  title text,
  category text,
  price numeric,
  discount smallint,
  thumbnail_url text,
  created_at timestamptz,
  views integer
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
DECLARE
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 24), 1), 50);
  v_category text := NULLIF(LOWER(btrim(COALESCE(p_category, ''))), '');
  v_sort text := COALESCE(NULLIF(btrim(p_sort_by), ''), 'newest');
BEGIN
  IF v_sort = 'price_asc' THEN
    RETURN QUERY
    SELECT
      p.id,
      p.title,
      p.category,
      p.price,
      p.discount,
      p.image_urls->>0 AS thumbnail_url,
      p.created_at,
      COALESCE(p.views, 0) AS views
    FROM public.products p
    WHERE p.is_live = true
      AND (v_category IS NULL OR LOWER(p.category) = v_category)
      AND (p_min_price IS NULL OR p.price >= p_min_price)
      AND (p_max_price IS NULL OR p.price <= p_max_price)
      AND (
        p_cursor_price IS NULL
        OR p_cursor_id IS NULL
        OR (p.price, p.id) > (p_cursor_price, p_cursor_id)
      )
    ORDER BY p.price ASC, p.id ASC
    LIMIT v_limit;

  ELSIF v_sort = 'price_desc' THEN
    RETURN QUERY
    SELECT
      p.id,
      p.title,
      p.category,
      p.price,
      p.discount,
      p.image_urls->>0 AS thumbnail_url,
      p.created_at,
      COALESCE(p.views, 0) AS views
    FROM public.products p
    WHERE p.is_live = true
      AND (v_category IS NULL OR LOWER(p.category) = v_category)
      AND (p_min_price IS NULL OR p.price >= p_min_price)
      AND (p_max_price IS NULL OR p.price <= p_max_price)
      AND (
        p_cursor_price IS NULL
        OR p_cursor_id IS NULL
        OR (p.price, p.id) < (p_cursor_price, p_cursor_id)
      )
    ORDER BY p.price DESC, p.id DESC
    LIMIT v_limit;

  ELSIF v_sort = 'popular' THEN
    RETURN QUERY
    SELECT
      p.id,
      p.title,
      p.category,
      p.price,
      p.discount,
      p.image_urls->>0 AS thumbnail_url,
      p.created_at,
      COALESCE(p.views, 0) AS views
    FROM public.products p
    WHERE p.is_live = true
      AND (v_category IS NULL OR LOWER(p.category) = v_category)
      AND (p_min_price IS NULL OR p.price >= p_min_price)
      AND (p_max_price IS NULL OR p.price <= p_max_price)
      AND (
        p_cursor_views IS NULL
        OR p_cursor_created_at IS NULL
        OR p_cursor_id IS NULL
        OR (COALESCE(p.views, 0), p.created_at, p.id) < (p_cursor_views, p_cursor_created_at, p_cursor_id)
      )
    ORDER BY COALESCE(p.views, 0) DESC, p.created_at DESC, p.id DESC
    LIMIT v_limit;

  ELSE
    -- Default: newest
    RETURN QUERY
    SELECT
      p.id,
      p.title,
      p.category,
      p.price,
      p.discount,
      p.image_urls->>0 AS thumbnail_url,
      p.created_at,
      COALESCE(p.views, 0) AS views
    FROM public.products p
    WHERE p.is_live = true
      AND (v_category IS NULL OR LOWER(p.category) = v_category)
      AND (p_min_price IS NULL OR p.price >= p_min_price)
      AND (p_max_price IS NULL OR p.price <= p_max_price)
      AND (
        p_cursor_created_at IS NULL
        OR p_cursor_id IS NULL
        OR (p.created_at, p.id) < (p_cursor_created_at, p_cursor_id)
      )
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT v_limit;
  END IF;
END;
$$;

-- 6. Centralized Full-Text + Trigram Product Search RPC
CREATE OR REPLACE FUNCTION public.search_products(
  p_query text,
  p_category text DEFAULT NULL,
  p_min_price numeric DEFAULT NULL,
  p_max_price numeric DEFAULT NULL,
  p_sort_by text DEFAULT 'relevance',
  p_limit integer DEFAULT 24,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  id text,
  title text,
  category text,
  price numeric,
  discount smallint,
  thumbnail_url text,
  created_at timestamptz,
  views integer,
  relevance_score real
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
DECLARE
  v_raw text := btrim(COALESCE(p_query, ''));
  v_escaped text;
  v_category text := NULLIF(LOWER(btrim(COALESCE(p_category, ''))), '');
  v_sort text := COALESCE(NULLIF(btrim(p_sort_by), ''), 'relevance');
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 24), 1), 50);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_tsquery tsquery;
  v_prefix_tsquery tsquery;
  v_tokens text[];
  v_prefix_expr text;
BEGIN
  IF v_raw = '' THEN
    RETURN;
  END IF;

  -- Escape LIKE metacharacters so user input cannot act as wildcards
  v_escaped := replace(replace(replace(v_raw, '\', '\\'), '%', '\%'), '_', '\_');

  -- Standard English websearch tsquery
  v_tsquery := websearch_to_tsquery('english', v_raw);

  -- Build safe prefix tsquery for partial-word autocomplete (e.g. "thermo" -> 'thermo':*)
  SELECT array_agg(tok || ':*')
  INTO v_tokens
  FROM regexp_split_to_table(btrim(regexp_replace(v_raw, '[^[:alnum:]\s]+', ' ', 'g')), '\s+') AS tok
  WHERE tok <> '';

  IF v_tokens IS NOT NULL AND array_length(v_tokens, 1) > 0 THEN
    v_prefix_expr := array_to_string(v_tokens, ' & ');
    BEGIN
      v_prefix_tsquery := to_tsquery('english', v_prefix_expr);
    EXCEPTION WHEN OTHERS THEN
      v_prefix_tsquery := NULL;
    END;
  END IF;

  RETURN QUERY
  WITH scored AS (
    SELECT
      p.id,
      p.title,
      p.category,
      p.price,
      p.discount,
      p.image_urls->>0 AS thumbnail_url,
      p.created_at,
      COALESCE(p.views, 0) AS views,
      (
        -- Strong title priority
        CASE
          WHEN LOWER(p.title) = LOWER(v_raw) THEN 4.0
          WHEN LOWER(p.title) LIKE LOWER(v_escaped) || '%' ESCAPE '\' THEN 2.5
          WHEN p.title ILIKE '%' || v_escaped || '%' ESCAPE '\' THEN 1.5
          ELSE 0.0
        END
        + COALESCE(extensions.word_similarity(v_raw, p.title), 0.0) * 1.8
        + COALESCE(ts_rank_cd('{0.1, 0.2, 0.4, 1.0}', p.fts, v_tsquery), 0.0) * 1.2
        + CASE
            WHEN v_prefix_tsquery IS NOT NULL
            THEN COALESCE(ts_rank_cd('{0.1, 0.2, 0.4, 1.0}', p.fts, v_prefix_tsquery), 0.0) * 0.6
            ELSE 0.0
          END
      )::real AS relevance_score
    FROM public.products p
    WHERE p.is_live = true
      AND (v_category IS NULL OR LOWER(p.category) = v_category)
      AND (p_min_price IS NULL OR p.price >= p_min_price)
      AND (p_max_price IS NULL OR p.price <= p_max_price)
      AND (
        (v_tsquery IS NOT NULL AND p.fts @@ v_tsquery)
        OR (v_prefix_tsquery IS NOT NULL AND p.fts @@ v_prefix_tsquery)
        OR p.title ILIKE '%' || v_escaped || '%' ESCAPE '\'
        OR extensions.similarity(p.title, v_raw) > 0.2
        OR extensions.word_similarity(v_raw, p.title) > 0.35
      )
  )
  SELECT
    s.id,
    s.title,
    s.category,
    s.price,
    s.discount,
    s.thumbnail_url,
    s.created_at,
    s.views,
    s.relevance_score
  FROM scored s
  ORDER BY
    CASE WHEN v_sort = 'newest' THEN s.created_at END DESC NULLS LAST,
    CASE WHEN v_sort = 'price_asc' THEN s.price END ASC NULLS LAST,
    CASE WHEN v_sort = 'price_desc' THEN s.price END DESC NULLS LAST,
    CASE WHEN v_sort = 'popular' THEN s.views END DESC NULLS LAST,
    CASE WHEN v_sort = 'relevance' OR v_sort NOT IN ('newest', 'price_asc', 'price_desc', 'popular') THEN s.relevance_score END DESC NULLS LAST,
    s.created_at DESC,
    s.id DESC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

-- 7. Active Categories Summary RPC (for filter controls)
CREATE OR REPLACE FUNCTION public.get_product_categories()
RETURNS TABLE (
  category text,
  product_count bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT
    MIN(p.category) AS category,
    COUNT(*)::bigint AS product_count
  FROM public.products p
  WHERE p.is_live = true
    AND p.category IS NOT NULL
    AND btrim(p.category) <> ''
  GROUP BY LOWER(p.category)
  ORDER BY COUNT(*) DESC, MIN(p.category) ASC;
$$;

GRANT EXECUTE ON FUNCTION public.get_homepage_sections(integer, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_products(text, numeric, numeric, text, integer, timestamptz, numeric, integer, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_products(text, text, numeric, numeric, text, integer, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_product_categories() TO anon, authenticated;
