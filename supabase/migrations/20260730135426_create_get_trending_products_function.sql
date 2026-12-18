CREATE OR REPLACE FUNCTION public.get_trending_products(p_limit integer DEFAULT 10)
RETURNS TABLE (
  id text,
  title text,
  price numeric,
  discount smallint,
  image_urls jsonb
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH recent_sales AS (
    SELECT s.product_id, COUNT(*) AS sales_count
    FROM public.sales s
    WHERE s.status = 'completed'
      AND s.created_at > now() - interval '30 days'
    GROUP BY s.product_id
  )
  SELECT
    p.id,
    p.title,
    p.price,
    p.discount,
    p.image_urls
  FROM public.products p
  LEFT JOIN recent_sales rs ON rs.product_id = p.id
  WHERE p.is_live = true
  ORDER BY
    (COALESCE(rs.sales_count, 0) * 10 + COALESCE(p.views, 0)) DESC,
    p.created_at DESC
  LIMIT p_limit;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_trending_products(integer) TO anon, authenticated;;
