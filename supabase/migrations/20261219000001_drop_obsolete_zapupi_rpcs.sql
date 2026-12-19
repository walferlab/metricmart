-- Migration: Remove obsolete ZapUPI RPC functions after complete migration to Cashfree
-- Target project: vhdztucelmbajtxgsfgw
-- All callers in application code were replaced by fulfill_payment_transaction,
-- mark_payment_transaction_state, and refund_payment_transaction.
-- Preserves all historical ZapUPI and Razorpay data rows and tables.
-- Never uses DROP CASCADE.

DROP FUNCTION IF EXISTS public.fulfill_zapupi_transaction(text, text, text, numeric, text, jsonb);
DROP FUNCTION IF EXISTS public.mark_zapupi_transaction_state(text, text, text, text, text, jsonb);
DROP FUNCTION IF EXISTS public.refund_zapupi_transaction(text, text);
