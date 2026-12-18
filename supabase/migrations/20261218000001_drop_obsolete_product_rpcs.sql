-- Phase 10: Safely remove obsolete product-discovery RPCs after all callers
-- have been migrated and pg_depend confirmed zero dependent objects.
-- Never uses DROP CASCADE.

DROP FUNCTION IF EXISTS public.get_main_feed(integer, integer, text);
DROP FUNCTION IF EXISTS public.get_trending_products(integer);
DROP FUNCTION IF EXISTS public.get_ai_search_results(text, extensions.vector, integer, integer, text);
