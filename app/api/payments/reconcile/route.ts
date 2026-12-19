import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/SupabaseAdmin";
import { verifyAndReconcileCashfreeOrder } from "@/lib/payments/cashfree";

function isAuthorizedCron(req: Request): boolean {
  const secret =
    process.env.PAYMENT_RECONCILE_SECRET ||
    process.env.CRON_SECRET ||
    process.env.SUPABASE_SECRET_KEY;

  if (!secret) return false;
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return false;

  const a = Buffer.from(token);
  const b = Buffer.from(secret);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Durable reconciliation endpoint for retrying queued Cashfree webhook events
 * (`retry_pending`) and reconciling stale Cashfree `pending` / `processing` orders.
 */
export async function POST(req: Request) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  // 1. Reconcile queued Cashfree webhook events
  const { data: queuedEvents } = await admin
    .from("payment_webhook_events")
    .select("id, order_id, retry_count")
    .eq("provider", "cashfree")
    .eq("processing_status", "retry_pending")
    .lte("next_retry_at", nowIso)
    .order("received_at", { ascending: true })
    .limit(20);

  let reconciledWebhooks = 0;
  for (const evt of queuedEvents ?? []) {
    const outcome = await verifyAndReconcileCashfreeOrder(admin, evt.order_id, {
      timeoutMs: 6000,
    });
    const nextCount = Number(evt.retry_count || 0) + 1;

    if (outcome.retryable && nextCount < 10) {
      const backoffMs = Math.min(300_000, 15_000 * 2 ** nextCount);
      await admin
        .from("payment_webhook_events")
        .update({
          retry_count: nextCount,
          next_retry_at: new Date(Date.now() + backoffMs).toISOString(),
          processing_error: outcome.error ?? "Retry scheduled",
        })
        .eq("id", evt.id);
    } else {
      await admin
        .from("payment_webhook_events")
        .update({
          processing_status: outcome.retryable ? "invalid" : "processed",
          processed: !outcome.retryable,
          retry_count: nextCount,
          processing_error: outcome.ok ? null : outcome.error ?? null,
          processed_at: !outcome.retryable ? new Date().toISOString() : null,
        })
        .eq("id", evt.id);
      reconciledWebhooks += 1;
    }
  }

  // 2. Reconcile stale Cashfree `pending` / `processing` orders older than 2 minutes
  const staleCutoff = new Date(Date.now() - 120_000).toISOString();
  const { data: staleOrders } = await admin
    .from("payment_transactions")
    .select("order_id")
    .eq("provider", "cashfree")
    .in("status", ["pending", "processing"])
    .lt("updated_at", staleCutoff)
    .order("created_at", { ascending: true })
    .limit(20);

  let reconciledOrders = 0;
  for (const tx of staleOrders ?? []) {
    await verifyAndReconcileCashfreeOrder(admin, tx.order_id, { timeoutMs: 6000 });
    reconciledOrders += 1;
  }

  return NextResponse.json({
    ok: true,
    reconciledWebhooks,
    reconciledOrders,
  });
}
