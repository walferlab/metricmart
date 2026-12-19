-- Migration: Cashfree Payments Schema & Provider-Neutral Atomic Fulfillment RPCs
-- Target project: vhdztucelmbajtxgsfgw
-- Preserves all historical ZapUPI and Razorpay sales, transactions, and webhook records.

-- 1. Extend payment_transactions non-destructively for Cashfree Payments
ALTER TABLE public.payment_transactions
  ALTER COLUMN provider SET DEFAULT 'cashfree';

ALTER TABLE public.payment_transactions
  ADD COLUMN IF NOT EXISTS cf_order_id text,
  ADD COLUMN IF NOT EXISTS payment_session_id text,
  ADD COLUMN IF NOT EXISTS customer_phone text;

CREATE UNIQUE INDEX IF NOT EXISTS payment_transactions_cf_order_id_idx
  ON public.payment_transactions (cf_order_id)
  WHERE cf_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS payment_transactions_provider_status_idx
  ON public.payment_transactions (provider, status, created_at DESC);

-- 2. Extend payment_webhook_events for Cashfree signature/event auditing
ALTER TABLE public.payment_webhook_events
  ADD COLUMN IF NOT EXISTS webhook_event_type text,
  ADD COLUMN IF NOT EXISTS webhook_idempotency_key text,
  ADD COLUMN IF NOT EXISTS cf_payment_id text;

-- 3. Atomic, idempotent payment fulfillment RPC (service_role only)
--    SECURITY DEFINER is required strictly to bypass RLS during trusted server-side fulfillment;
--    EXECUTE is revoked from PUBLIC, anon, and authenticated and granted exclusively to service_role.
CREATE OR REPLACE FUNCTION public.fulfill_payment_transaction(
  p_order_id text,
  p_cf_order_id text DEFAULT NULL,
  p_provider_txn_id text DEFAULT NULL,
  p_utr text DEFAULT NULL,
  p_paid_amount numeric DEFAULT NULL,
  p_provider_environment text DEFAULT NULL,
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
  v_wallet public.wallets%ROWTYPE;
  v_credit_amount numeric;
  v_new_balance numeric;
BEGIN
  IF p_order_id IS NULL OR btrim(p_order_id) = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_ORDER_ID', 'message', 'Order ID is required');
  END IF;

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

  -- Idempotent return if already paid
  IF v_tx.status = 'paid' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'already_fulfilled', true,
      'sale_id', v_tx.sale_id,
      'status', 'paid',
      'transaction_type', v_tx.transaction_type
    );
  END IF;

  -- Never overwrite terminal states (failed, expired, refunded)
  IF v_tx.status IN ('failed', 'expired', 'refunded') THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVALID_STATE_TRANSITION',
      'status', v_tx.status,
      'message', format('Cannot fulfill transaction in terminal status: %s', v_tx.status)
    );
  END IF;

  -- Validate currency
  IF UPPER(COALESCE(v_tx.currency, '')) <> 'INR' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVALID_CURRENCY',
      'message', 'Unsupported currency'
    );
  END IF;

  -- Verify Cashfree order reference matches if previously bound
  IF v_tx.cf_order_id IS NOT NULL
     AND p_cf_order_id IS NOT NULL
     AND btrim(p_cf_order_id) <> ''
     AND v_tx.cf_order_id <> p_cf_order_id THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'PROVIDER_ORDER_MISMATCH',
      'message', 'Provider order ID conflicts with previously recorded order'
    );
  END IF;

  -- Detect conflicting provider_txn_id (e.g. cf_payment_id) if already bound to a different ID
  IF v_tx.provider_txn_id IS NOT NULL
     AND p_provider_txn_id IS NOT NULL
     AND btrim(p_provider_txn_id) <> ''
     AND v_tx.provider_txn_id <> p_provider_txn_id THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'TXN_ID_CONFLICT',
      'message', 'Provider transaction ID conflicts with previously recorded transaction ID'
    );
  END IF;

  -- Validate paid amount matches expected amount
  IF p_paid_amount IS NULL OR ABS(p_paid_amount - v_tx.expected_amount) > 0.01 THEN
    UPDATE public.payment_transactions
    SET
      status = 'failed',
      failure_reason = format('Amount mismatch: expected %s, got %s', v_tx.expected_amount, p_paid_amount),
      cf_order_id = COALESCE(NULLIF(btrim(p_cf_order_id), ''), cf_order_id),
      provider_txn_id = COALESCE(NULLIF(btrim(p_provider_txn_id), ''), provider_txn_id),
      provider_utr = COALESCE(NULLIF(btrim(p_utr), ''), provider_utr),
      provider_environment = COALESCE(NULLIF(btrim(p_provider_environment), ''), provider_environment),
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

  IF v_tx.transaction_type = 'product_purchase' THEN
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
      NULLIF(btrim(p_provider_txn_id), ''),
      NULLIF(btrim(p_utr), ''),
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

    IF v_tx.seller_id IS NOT NULL THEN
      SELECT * INTO v_wallet
      FROM public.wallets
      WHERE seller_id = v_tx.seller_id;

      IF FOUND THEN
        v_credit_amount := v_tx.expected_amount - ROUND(v_tx.expected_amount * 0.07, 2);
        INSERT INTO public.wallet_ledger (
          wallet_id, seller_id, transaction_id, sale_id, entry_type, amount, balance_after
        )
        VALUES (
          v_wallet.id, v_tx.seller_id, v_tx.id, v_sale_id, 'sale_earning', v_credit_amount, v_wallet.total_earnings
        )
        ON CONFLICT (transaction_id, entry_type) DO NOTHING;
      END IF;
    END IF;

  ELSIF v_tx.transaction_type = 'wallet_deposit' THEN
    SELECT *
    INTO v_wallet
    FROM public.wallets
    WHERE seller_id = v_tx.seller_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'WALLET_NOT_FOUND',
        'message', 'Target wallet does not exist'
      );
    END IF;

    v_credit_amount := v_tx.expected_amount;

    INSERT INTO public.wallet_ledger (
      wallet_id, seller_id, transaction_id, sale_id, entry_type, amount, balance_after
    )
    VALUES (
      v_wallet.id, v_tx.seller_id, v_tx.id, NULL, 'wallet_deposit', v_credit_amount, COALESCE(v_wallet.total_earnings, 0) + v_credit_amount
    )
    ON CONFLICT (transaction_id, entry_type) DO NOTHING;

    IF FOUND THEN
      UPDATE public.wallets
      SET
        total_earnings = COALESCE(total_earnings, 0) + v_credit_amount,
        updated_at = now()
      WHERE id = v_wallet.id
      RETURNING total_earnings INTO v_new_balance;
    END IF;
  END IF;

  UPDATE public.payment_transactions
  SET
    status = 'paid',
    sale_id = COALESCE(v_sale_id, sale_id),
    cf_order_id = COALESCE(NULLIF(btrim(p_cf_order_id), ''), cf_order_id),
    provider_txn_id = COALESCE(NULLIF(btrim(p_provider_txn_id), ''), provider_txn_id),
    provider_utr = COALESCE(NULLIF(btrim(p_utr), ''), provider_utr),
    provider_environment = COALESCE(NULLIF(btrim(p_provider_environment), ''), provider_environment),
    verified_amount = p_paid_amount,
    raw_status_response = COALESCE(p_raw_status_response, raw_status_response),
    failure_reason = NULL,
    completed_at = COALESCE(completed_at, now()),
    last_reconciled_at = now(),
    updated_at = now()
  WHERE id = v_tx.id;

  RETURN jsonb_build_object(
    'ok', true,
    'already_fulfilled', false,
    'sale_id', v_sale_id,
    'status', 'paid',
    'transaction_type', v_tx.transaction_type
  );
END;
$$;

-- 4. Safe state transition RPC (pending -> processing/failed/expired, processing -> failed/expired)
CREATE OR REPLACE FUNCTION public.mark_payment_transaction_state(
  p_order_id text,
  p_target_status text,
  p_reason text DEFAULT NULL,
  p_cf_order_id text DEFAULT NULL,
  p_provider_txn_id text DEFAULT NULL,
  p_provider_environment text DEFAULT NULL,
  p_raw_response jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx public.payment_transactions%ROWTYPE;
BEGIN
  IF p_target_status NOT IN ('processing', 'failed', 'expired') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_TARGET_STATUS');
  END IF;

  SELECT *
  INTO v_tx
  FROM public.payment_transactions
  WHERE order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  END IF;

  IF v_tx.status IN ('paid', 'refunded') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'already_fulfilled', (v_tx.status = 'paid'),
      'sale_id', v_tx.sale_id,
      'status', v_tx.status
    );
  END IF;

  IF v_tx.status IN ('failed', 'expired') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'sale_id', v_tx.sale_id,
      'status', v_tx.status
    );
  END IF;

  UPDATE public.payment_transactions
  SET
    status = p_target_status,
    failure_reason = CASE WHEN p_target_status IN ('failed', 'expired') THEN COALESCE(p_reason, failure_reason) ELSE failure_reason END,
    cf_order_id = COALESCE(NULLIF(btrim(p_cf_order_id), ''), cf_order_id),
    provider_txn_id = COALESCE(NULLIF(btrim(p_provider_txn_id), ''), provider_txn_id),
    provider_environment = COALESCE(NULLIF(btrim(p_provider_environment), ''), provider_environment),
    raw_status_response = COALESCE(p_raw_response, raw_status_response),
    last_reconciled_at = now(),
    updated_at = now()
  WHERE id = v_tx.id;

  RETURN jsonb_build_object('ok', true, 'status', p_target_status);
END;
$$;

-- 5. Atomic Refund RPC (paid -> refunded, reverses sale & records wallet_ledger debit once)
CREATE OR REPLACE FUNCTION public.refund_payment_transaction(
  p_order_id text,
  p_reason text DEFAULT 'Refund processed'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx public.payment_transactions%ROWTYPE;
  v_wallet public.wallets%ROWTYPE;
  v_debit_amount numeric;
BEGIN
  SELECT *
  INTO v_tx
  FROM public.payment_transactions
  WHERE order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  END IF;

  IF v_tx.status = 'refunded' THEN
    RETURN jsonb_build_object('ok', true, 'already_refunded', true, 'status', 'refunded');
  END IF;

  IF v_tx.status <> 'paid' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_STATE_TRANSITION', 'status', v_tx.status);
  END IF;

  IF v_tx.transaction_type = 'product_purchase' AND v_tx.sale_id IS NOT NULL THEN
    UPDATE public.sales
    SET status = 'refunded'
    WHERE id = v_tx.sale_id AND status = 'completed';

    IF v_tx.seller_id IS NOT NULL THEN
      SELECT * INTO v_wallet FROM public.wallets WHERE seller_id = v_tx.seller_id;
      IF FOUND THEN
        v_debit_amount := v_tx.expected_amount - ROUND(v_tx.expected_amount * 0.07, 2);
        INSERT INTO public.wallet_ledger (
          wallet_id, seller_id, transaction_id, sale_id, entry_type, amount, balance_after
        )
        VALUES (
          v_wallet.id, v_tx.seller_id, v_tx.id, v_tx.sale_id, 'refund_debit', -v_debit_amount, v_wallet.total_earnings
        )
        ON CONFLICT (transaction_id, entry_type) DO NOTHING;
      END IF;
    END IF;
  ELSIF v_tx.transaction_type = 'wallet_deposit' THEN
    SELECT * INTO v_wallet FROM public.wallets WHERE seller_id = v_tx.seller_id FOR UPDATE;
    IF FOUND THEN
      v_debit_amount := v_tx.expected_amount;
      INSERT INTO public.wallet_ledger (
        wallet_id, seller_id, transaction_id, sale_id, entry_type, amount, balance_after
      )
      VALUES (
        v_wallet.id, v_tx.seller_id, v_tx.id, NULL, 'refund_debit', -v_debit_amount, COALESCE(v_wallet.total_earnings, 0) - v_debit_amount
      )
      ON CONFLICT (transaction_id, entry_type) DO NOTHING;

      IF FOUND THEN
        UPDATE public.wallets
        SET total_earnings = COALESCE(total_earnings, 0) - v_debit_amount, updated_at = now()
        WHERE id = v_wallet.id;
      END IF;
    END IF;
  END IF;

  UPDATE public.payment_transactions
  SET
    status = 'refunded',
    failure_reason = COALESCE(p_reason, 'Refund processed'),
    updated_at = now()
  WHERE id = v_tx.id;

  RETURN jsonb_build_object('ok', true, 'already_refunded', false, 'status', 'refunded');
END;
$$;

REVOKE ALL ON FUNCTION public.fulfill_payment_transaction(text, text, text, text, numeric, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fulfill_payment_transaction(text, text, text, text, numeric, text, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.mark_payment_transaction_state(text, text, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_payment_transaction_state(text, text, text, text, text, text, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.refund_payment_transaction(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_payment_transaction(text, text) TO service_role;
