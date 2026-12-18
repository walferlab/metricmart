-- Migration: Supabase Storage (product-assets private bucket + RLS) and ZapUPI Payment Schema
-- Target project: vhdztucelmbajtxgsfgw
-- Preserves all historical Razorpay sales records, triggers, and existing buckets.

-- 1. Create private bucket for product downloadable assets (PDFs, ZIPs, EPUBs)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-assets',
  'product-assets',
  false,
  104857600,
  ARRAY[
    'application/pdf',
    'application/zip',
    'application/x-zip-compressed',
    'application/epub+zip'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Strict Supabase Storage RLS policies for product-assets
--    Path convention: <seller_uuid>/<filename>
--    Public/anon users have zero direct read access; buyer downloads use short-lived server-signed URLs.
DROP POLICY IF EXISTS "Sellers can upload own product assets" ON storage.objects;
CREATE POLICY "Sellers can upload own product assets"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'product-assets'
  AND (storage.foldername(name))[1] = (auth.uid())::text
);

DROP POLICY IF EXISTS "Sellers can view own product assets" ON storage.objects;
CREATE POLICY "Sellers can view own product assets"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'product-assets'
  AND (storage.foldername(name))[1] = (auth.uid())::text
);

DROP POLICY IF EXISTS "Sellers can update own product assets" ON storage.objects;
CREATE POLICY "Sellers can update own product assets"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'product-assets'
  AND (storage.foldername(name))[1] = (auth.uid())::text
  AND owner = auth.uid()
)
WITH CHECK (
  bucket_id = 'product-assets'
  AND (storage.foldername(name))[1] = (auth.uid())::text
);

DROP POLICY IF EXISTS "Sellers can delete own product assets" ON storage.objects;
CREATE POLICY "Sellers can delete own product assets"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'product-assets'
  AND (storage.foldername(name))[1] = (auth.uid())::text
  AND owner = auth.uid()
);

-- 3. Extend public.sales non-destructively for multi-provider / ZapUPI support
--    Existing Razorpay rows retain razorpay_payment_id and payment_provider = 'razorpay'.
ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS payment_provider text NOT NULL DEFAULT 'razorpay',
  ADD COLUMN IF NOT EXISTS provider_order_id text,
  ADD COLUMN IF NOT EXISTS provider_txn_id text,
  ADD COLUMN IF NOT EXISTS provider_utr text;

CREATE UNIQUE INDEX IF NOT EXISTS sales_provider_order_id_key
  ON public.sales (provider_order_id)
  WHERE provider_order_id IS NOT NULL;

-- 4. ZapUPI / provider payment transactions ledger
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id text PRIMARY KEY DEFAULT public.gen_ell_char_id(11),
  order_id text UNIQUE NOT NULL,
  provider text NOT NULL DEFAULT 'zapupi',
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  seller_id uuid REFERENCES public.sellers(id) ON DELETE SET NULL,
  buyer_user_id uuid,
  checkout_token_hash text,
  coupon_code text,
  base_amount numeric NOT NULL,
  discount_amount numeric NOT NULL DEFAULT 0,
  expected_amount numeric NOT NULL,
  verified_amount numeric,
  currency text NOT NULL DEFAULT 'INR',
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'completed', 'failed', 'expired')),
  payment_url text,
  provider_pay_id text,
  provider_txn_id text,
  provider_utr text,
  sale_id text REFERENCES public.sales(id) ON DELETE SET NULL,
  failure_reason text,
  raw_create_response jsonb,
  raw_status_response jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS payment_transactions_status_created_at_idx
  ON public.payment_transactions (status, created_at DESC);

CREATE INDEX IF NOT EXISTS payment_transactions_product_id_idx
  ON public.payment_transactions (product_id);

CREATE INDEX IF NOT EXISTS payment_transactions_buyer_user_id_idx
  ON public.payment_transactions (buyer_user_id)
  WHERE buyer_user_id IS NOT NULL;

ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Buyers can view own payment transactions" ON public.payment_transactions;
CREATE POLICY "Buyers can view own payment transactions"
ON public.payment_transactions
FOR SELECT
TO authenticated
USING (auth.uid() = buyer_user_id);

DROP POLICY IF EXISTS "Sellers can view product payment transactions" ON public.payment_transactions;
CREATE POLICY "Sellers can view product payment transactions"
ON public.payment_transactions
FOR SELECT
TO authenticated
USING (auth.uid() = seller_id);

-- 5. Webhook deduplication & audit table (server-only via service_role)
CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  order_id text NOT NULL,
  dedupe_key text UNIQUE NOT NULL,
  provider_status text,
  txn_id text,
  utr text,
  amount numeric,
  payload jsonb NOT NULL,
  processed boolean NOT NULL DEFAULT false,
  processing_error text,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

CREATE INDEX IF NOT EXISTS payment_webhook_events_order_id_idx
  ON public.payment_webhook_events (order_id, received_at DESC);

ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;

-- 6. Atomic, idempotent fulfillment RPC (service_role only)
--    Locks transaction row, verifies expected_amount, inserts into public.sales
--    (triggering wallet & coupon updates atomically), and marks transaction completed.
CREATE OR REPLACE FUNCTION public.fulfill_zapupi_transaction(
  p_order_id text,
  p_provider_txn_id text DEFAULT NULL,
  p_utr text DEFAULT NULL,
  p_paid_amount numeric DEFAULT NULL,
  p_raw_status_response jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx public.payment_transactions%ROWTYPE;
  v_sale_id text;
  v_coupon public.coupons%ROWTYPE;
BEGIN
  SELECT *
  INTO v_tx
  FROM public.payment_transactions
  WHERE order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'NOT_FOUND',
      'message', 'Transaction not found'
    );
  END IF;

  -- Idempotent return if already fulfilled
  IF v_tx.status = 'completed' AND v_tx.sale_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'already_fulfilled', true,
      'sale_id', v_tx.sale_id,
      'status', 'completed'
    );
  END IF;

  -- Amount mismatch guard (tolerance of 0.01 INR for 2-decimal rounding)
  IF p_paid_amount IS NULL OR ABS(p_paid_amount - v_tx.expected_amount) > 0.01 THEN
    UPDATE public.payment_transactions
    SET
      status = 'failed',
      failure_reason = format('Amount mismatch: expected %s, got %s', v_tx.expected_amount, p_paid_amount),
      provider_txn_id = COALESCE(p_provider_txn_id, provider_txn_id),
      provider_utr = COALESCE(p_utr, provider_utr),
      verified_amount = p_paid_amount,
      raw_status_response = COALESCE(p_raw_status_response, raw_status_response),
      updated_at = now()
    WHERE id = v_tx.id;

    RETURN jsonb_build_object(
      'ok', false,
      'code', 'AMOUNT_MISMATCH',
      'message', 'Paid amount does not match expected order amount'
    );
  END IF;

  -- Lock coupon row if one was applied (coupon usage is incremented by sales trigger)
  IF v_tx.coupon_code IS NOT NULL THEN
    SELECT *
    INTO v_coupon
    FROM public.coupons
    WHERE UPPER(coupon_code) = UPPER(v_tx.coupon_code)
    FOR UPDATE;
  END IF;

  -- Insert completed sale once per provider_order_id; triggers handle wallet & coupon increment
  INSERT INTO public.sales (
    product_id,
    seller_id,
    amount_paid,
    payment_provider,
    provider_order_id,
    provider_txn_id,
    provider_utr,
    status,
    coupon_code
  )
  VALUES (
    v_tx.product_id,
    v_tx.seller_id,
    v_tx.expected_amount,
    v_tx.provider,
    v_tx.order_id,
    p_provider_txn_id,
    p_utr,
    'completed',
    v_tx.coupon_code
  )
  ON CONFLICT (provider_order_id) WHERE provider_order_id IS NOT NULL
  DO NOTHING
  RETURNING id INTO v_sale_id;

  IF v_sale_id IS NULL THEN
    SELECT id INTO v_sale_id
    FROM public.sales
    WHERE provider_order_id = v_tx.order_id;
  END IF;

  UPDATE public.payment_transactions
  SET
    status = 'completed',
    sale_id = v_sale_id,
    provider_txn_id = COALESCE(p_provider_txn_id, provider_txn_id),
    provider_utr = COALESCE(p_utr, provider_utr),
    verified_amount = p_paid_amount,
    raw_status_response = COALESCE(p_raw_status_response, raw_status_response),
    failure_reason = NULL,
    completed_at = COALESCE(completed_at, now()),
    updated_at = now()
  WHERE id = v_tx.id;

  RETURN jsonb_build_object(
    'ok', true,
    'already_fulfilled', false,
    'sale_id', v_sale_id,
    'status', 'completed'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_zapupi_transaction_failed(
  p_order_id text,
  p_reason text DEFAULT 'Payment failed',
  p_raw_status_response jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx public.payment_transactions%ROWTYPE;
BEGIN
  SELECT *
  INTO v_tx
  FROM public.payment_transactions
  WHERE order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  END IF;

  -- Never overwrite a completed transaction
  IF v_tx.status = 'completed' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'already_fulfilled', true,
      'sale_id', v_tx.sale_id,
      'status', 'completed'
    );
  END IF;

  UPDATE public.payment_transactions
  SET
    status = 'failed',
    failure_reason = COALESCE(p_reason, 'Payment failed'),
    raw_status_response = COALESCE(p_raw_status_response, raw_status_response),
    updated_at = now()
  WHERE id = v_tx.id;

  RETURN jsonb_build_object('ok', true, 'status', 'failed');
END;
$$;

REVOKE ALL ON FUNCTION public.fulfill_zapupi_transaction(text, text, text, numeric, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fulfill_zapupi_transaction(text, text, text, numeric, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.mark_zapupi_transaction_failed(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_zapupi_transaction_failed(text, text, jsonb) TO service_role;
