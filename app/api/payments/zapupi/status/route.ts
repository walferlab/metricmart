import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/SupabaseAdmin";
import { createClient as createServerClient } from "@/utils/SupabaseServer";
import {
  ORDER_ID_RE,
  verifyAndReconcileZapUpiOrder,
  verifyCheckoutTokenHash,
} from "@/lib/payments/zapupi";

async function setPurchaseAccessCookie(saleId: string) {
  const cookieStore = await cookies();
  cookieStore.set(`purchase_${saleId}`, saleId, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: 3600,
    path: "/",
  });
}

async function loadVerifiedReceipt(admin: SupabaseClient, orderId: string) {
  const { data } = await admin
    .from("payment_transactions")
    .select(
      "order_id, sale_id, product_id, expected_amount, verified_amount, currency, completed_at, provider_utr, products(title)"
    )
    .eq("order_id", orderId)
    .maybeSingle();

  if (!data) return null;

  const productRel = Array.isArray(data.products)
    ? data.products[0]
    : data.products;

  return {
    orderId: data.order_id,
    status: "paid" as const,
    saleId: data.sale_id,
    productId: data.product_id,
    productTitle: (productRel as { title?: string } | null)?.title ?? null,
    amountPaid: Number(data.verified_amount ?? data.expected_amount ?? 0),
    currency: data.currency ?? "INR",
    paidAt: data.completed_at ?? new Date().toISOString(),
    utr: data.provider_utr ?? null,
  };
}

async function handleStatusCheck(orderId: string) {
  if (!orderId || !ORDER_ID_RE.test(orderId)) {
    return NextResponse.json({ error: "Invalid orderId" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: tx, error: txError } = await admin
    .from("payment_transactions")
    .select(
      "id, order_id, buyer_user_id, checkout_token_hash, status, sale_id, failure_reason"
    )
    .eq("order_id", orderId)
    .maybeSingle();

  if (txError || !tx) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const serverSupabase = await createServerClient();
  const {
    data: { user },
  } = await serverSupabase.auth.getUser();

  const cookieStore = await cookies();
  const orderCookie = cookieStore.get(`mm_zap_order_${orderId}`)?.value;

  const authorized = tx.buyer_user_id
    ? Boolean(user?.id && tx.buyer_user_id === user.id)
    : verifyCheckoutTokenHash(orderCookie, tx.checkout_token_hash);

  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  if (tx.status === "paid" && tx.sale_id) {
    await setPurchaseAccessCookie(tx.sale_id);
    const receipt = await loadVerifiedReceipt(admin, tx.order_id);
    return NextResponse.json(
      receipt ?? {
        orderId: tx.order_id,
        status: "paid",
        saleId: tx.sale_id,
      }
    );
  }

  if (
    tx.status === "failed" ||
    tx.status === "expired" ||
    tx.status === "refunded"
  ) {
    return NextResponse.json({
      orderId: tx.order_id,
      status: tx.status,
      error: tx.failure_reason ?? `Payment ${tx.status}`,
    });
  }

  const outcome = await verifyAndReconcileZapUpiOrder(admin, tx.order_id, {
    timeoutMs: 6000,
  });

  if (outcome.status === "paid" && outcome.saleId) {
    await setPurchaseAccessCookie(outcome.saleId);
    const receipt = await loadVerifiedReceipt(admin, tx.order_id);
    return NextResponse.json(
      receipt ?? {
        orderId: tx.order_id,
        status: "paid",
        saleId: outcome.saleId,
      }
    );
  }

  if (outcome.status === "failed" || outcome.status === "expired") {
    const httpStatus = outcome.code === "AMOUNT_MISMATCH" ? 409 : 200;
    return NextResponse.json(
      {
        orderId: tx.order_id,
        status: outcome.status,
        error: outcome.error ?? "Payment failed",
      },
      { status: httpStatus }
    );
  }

  return NextResponse.json({
    orderId: tx.order_id,
    status: outcome.status,
    ...(outcome.retryable ? { warning: outcome.error } : {}),
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { orderId?: string };
    return await handleStatusCheck(body.orderId ?? "");
  } catch (err) {
    console.error("[zapupi/status] POST error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const orderId = searchParams.get("orderId") ?? "";
    return await handleStatusCheck(orderId);
  } catch (err) {
    console.error("[zapupi/status] GET error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
