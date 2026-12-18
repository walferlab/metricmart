-- Migration: Harden ZapUPI Payment State Machine, Wallet Ledger, Webhook Queue & DB Security
-- Target project: vhdztucelmbajtxgsfgw
-- Preserves all historical Razorpay sales records and existing wallet triggers.

-- 1. Extend payment_transactions for full state machine, idempotency, and wallet deposits
ALTER TABLE public.payment_transactions
  DROP CONSTRAINT IF EXISTS payment_transactions_status_check;

UPDATE public.payment_transactions
SET status = 'paid'
WHERE status = 'completed';

ALTER TABLE public.payment_transactions
  ALTER COLUMN product_id DROP NOT NULL;

ALTER TABLE public.payment_transactions
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS transaction_type text NOT NULL DEFAULT 'product_purchase',
  ADD COLUMN IF NOT EXISTS provider_environment text,
  ADD COLUMN IF NOT EXISTS reconcile_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_reconciled_at timestamptz,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 minutes');

ALTER TABLE public.payment_transactions
  DROP CONSTRAINT IF EXISTS payment_transactions_status_check,
  ADD CONSTRAINT payment_transactions_status_check
    CHECK (status IN ('pending', 'processing', 'paid', 'failed', 'expired', 'refunded'));

ALTER TABLE public.payment_transactions
  DROP CONSTRAINT IF EXISTS payment_transactions_type_check,
  ADD CONSTRAINT payment_transactions_type_check
    CHECK (transaction_type IN ('product_purchase', 'wallet_deposit'));

ALTER TABLE public.payment_transactions
  DROP CONSTRAINT IF EXISTS payment_transactions_type_target_chk,
  ADD CONSTRAINT payment_transactions_type_target_chk
    CHECK (
      (transaction_type = 'product_purchase' AND product_id IS NOT NULL)
      OR (transaction_type = 'wallet_deposit' AND seller_id IS NOT NULL)
    );

CREATE UNIQUE INDEX IF NOT EXISTS payment_transactions_idempotency_key_idx
  ON public.payment_transactions (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS payment_transactions_pending_expires_idx
  ON public.payment_transactions (status, expires_at)
  WHERE status IN ('pending', 'processing');

-- 2. Database-level Payment State Machine guard trigger
CREATE OR REPLACE FUNCTION public.enforce_payment_transaction_state_machine()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'pending' AND NEW.status IN ('processing', 'paid', 'failed', 'expired') THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'processing' AND NEW.status IN ('paid', 'failed', 'expired') THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'paid' AND NEW.status = 'refunded' THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Invalid payment_transactions state transition: % -> % (order_id=%)',
    OLD.status, NEW.status, OLD.order_id
    USING ERRCODE = 'check_violation';
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_payment_transaction_state_machine ON public.payment_transactions;
CREATE TRIGGER trg_enforce_payment_transaction_state_machine
  BEFORE UPDATE OF status ON public.payment_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_payment_transaction_state_machine();

REVOKE EXECUTE ON FUNCTION public.enforce_payment_transaction_state_machine() FROM PUBLIC, anon, authenticated;

-- 3. Extend payment_webhook_events for durable processing & anomaly auditing
ALTER TABLE public.payment_webhook_events
  ADD COLUMN IF NOT EXISTS environment text,
  ADD COLUMN IF NOT EXISTS processing_status text NOT NULL DEFAULT 'received',
  ADD COLUMN IF NOT EXISTS source_ip text,
  ADD COLUMN IF NOT EXISTS retry_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS next_retry_at timestamptz;

ALTER TABLE public.payment_webhook_events
  DROP CONSTRAINT IF EXISTS payment_webhook_events_processing_status_check,
  ADD CONSTRAINT payment_webhook_events_processing_status_check
    CHECK (processing_status IN ('received', 'processed', 'retry_pending', 'ignored_duplicate', 'contradictory', 'invalid'));

CREATE INDEX IF NOT EXISTS payment_webhook_events_retry_idx
  ON public.payment_webhook_events (processing_status, next_retry_at)
  WHERE processing_status = 'retry_pending';

-- 4. Wallet Ledger table (immutable audit log + unique idempotency per transaction & entry_type)
CREATE TABLE IF NOT EXISTS public.wallet_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id text NOT NULL REFERENCES public.wallets(id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL REFERENCES public.sellers(id) ON DELETE RESTRICT,
  transaction_id text NOT NULL REFERENCES public.payment_transactions(id) ON DELETE RESTRICT,
  sale_id text REFERENCES public.sales(id) ON DELETE RESTRICT,
  entry_type text NOT NULL CHECK (entry_type IN ('sale_earning', 'wallet_deposit', 'refund_debit')),
  amount numeric NOT NULL,
  balance_after numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (transaction_id, entry_type)
);

CREATE INDEX IF NOT EXISTS wallet_ledger_seller_created_at_idx
  ON public.wallet_ledger (seller_id, created_at DESC);

ALTER TABLE public.wallet_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Sellers can view own wallet ledger" ON public.wallet_ledger;
CREATE POLICY "Sellers can view own wallet ledger"
  ON public.wallet_ledger
  FOR SELECT
  TO authenticated
  USING (auth.uid() = seller_id);

-- 5. Harden existing trigger search_path and revoke direct execute on trigger functions
ALTER FUNCTION public.update_wallet_on_new_sale() SET search_path = public;
ALTER FUNCTION public.increment_coupon_usage() SET search_path = public;
ALTER FUNCTION public.process_withdrawal_lifecycle() SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.update_wallet_on_new_sale() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.increment_coupon_usage() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.process_withdrawal_lifecycle() FROM PUBLIC, anon, authenticated;

-- 6. Replace fulfill_zapupi_transaction with full state machine + wallet ledger + deposit support
--    SECURITY DEFINER is required to bypass RLS strictly for trusted server-side fulfillment;
--    EXECUTE is revoked from PUBLIC, anon, authenticated and granted exclusively to service_role.
DROP FUNCTION IF EXISTS public.fulfill_zapupi_transaction(text, text, text, numeric, jsonb);

CREATE OR REPLACE FUNCTION public.fulfill_zapupi_transaction(
  p_order_id text,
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

  -- Do not silently overwrite terminal states (failed, expired, refunded)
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

  -- Detect contradictory provider_txn_id if already bound to a different ID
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

-- 7. Safe state transition RPC (pending -> processing/failed/expired, processing -> failed/expired)
DROP FUNCTION IF EXISTS public.mark_zapupi_transaction_failed(text, text, jsonb);

CREATE OR REPLACE FUNCTION public.mark_zapupi_transaction_state(
  p_order_id text,
  p_target_status text,
  p_reason text DEFAULT NULL,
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

  -- Never downgrade a paid or refunded transaction
  IF v_tx.status IN ('paid', 'refunded') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'already_fulfilled', (v_tx.status = 'paid'),
      'sale_id', v_tx.sale_id,
      'status', v_tx.status
    );
  END IF;

  -- Ignore duplicate/late transitions out of failed/expired
  IF v_tx.status IN ('failed', 'expired') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'sale_id', v_tx.sale_id,
      'status', v_tx.status
    );
  END IF;

  -- Prevent processing -> processing from failing trigger
  UPDATE public.payment_transactions
  SET
    status = p_target_status,
    failure_reason = CASE WHEN p_target_status IN ('failed', 'expired') THEN COALESCE(p_reason, failure_reason) ELSE failure_reason END,
    provider_txn_id = COALESCE(NULLIF(btrim(p_provider_txn_id), ''), provider_txn_id),
    provider_environment = COALESCE(NULLIF(btrim(p_provider_environment), ''), provider_environment),
    raw_status_response = COALESCE(p_raw_response, raw_status_response),
    last_reconciled_at = now(),
    updated_at = now()
  WHERE id = v_tx.id;

  RETURN jsonb_build_object('ok', true, 'status', p_target_status);
END;
$$;

-- 8. Atomic Refund RPC (paid -> refunded, reverses sale & records wallet_ledger debit once)
CREATE OR REPLACE FUNCTION public.refund_zapupi_transaction(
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
    -- Existing trigger on_sale_status_update_wallet deducts seller_earning when status changes completed -> refunded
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

REVOKE ALL ON FUNCTION public.fulfill_zapupi_transaction(text, text, text, numeric, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fulfill_zapupi_transaction(text, text, text, numeric, text, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.mark_zapupi_transaction_state(text, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_zapupi_transaction_state(text, text, text, text, text, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.refund_zapupi_transaction(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_zapupi_transaction(text, text) TO service_role;
