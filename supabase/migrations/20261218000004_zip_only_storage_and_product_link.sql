-- Migration: Enforce ZIP-only (< 50 MB) private product assets & link Storage access to paid products
-- Target project: vhdztucelmbajtxgsfgw

-- 1. Restrict private `product-assets` bucket strictly to ZIP archives smaller than 50 MB
UPDATE storage.buckets
SET
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = ARRAY[
    'application/zip',
    'application/x-zip-compressed',
    'multipart/x-zip'
  ]
WHERE id = 'product-assets';

-- 2. Link private `product-assets` object reads directly to `public.products` + paid purchases
--    Anonymous/unpaid clients have zero direct access; guest buyers continue to use signed server downloads.
DROP POLICY IF EXISTS "Buyers can view purchased product assets" ON storage.objects;
CREATE POLICY "Buyers can view purchased product assets"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'product-assets'
  AND EXISTS (
    SELECT 1
    FROM public.payment_transactions pt
    JOIN public.sales s ON s.id = pt.sale_id
    JOIN public.products p ON p.id = pt.product_id
    WHERE pt.buyer_user_id = auth.uid()
      AND pt.status = 'paid'
      AND s.status = 'completed'
      AND (
        p.asset_url = 'storage://product-assets/' || storage.objects.name
        OR p.asset_url = 'product-assets/' || storage.objects.name
        OR p.asset_url = storage.objects.name
      )
  )
);
