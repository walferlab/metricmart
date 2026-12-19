import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/SupabaseAdmin";
import { createClient as createServerClient } from "@/utils/SupabaseServer";
import {
  ORDER_ID_RE,
  verifyAndReconcileCashfreeOrder,
  verifyCheckoutTokenHash,
} from "@/lib/payments/cashfree";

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
      "order_id, sale_id, product_id, cf_order_id, provider_txn_id, provider_utr, expected_amount, verified_amount, currency, completed_at, products(title)"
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
    cfOrderId: data.cf_order_id ?? null,
    cfPaymentId: data.provider_txn_id ?? null,
    utr: data.provider_utr ?? null,
  };
}

async function handleStatusCheck(orderId: string) {
  if (!orderId || !ORDER_ID_RE.test(orderId)) {
    return NextResponse.json(
      { error: "Invalid order reference." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: tx, error: txError } = await admin
    .from("payment_transactions")
    .select(
      "id, order_id, provider, buyer_user_id, checkout_token_hash, status, sale_id"
    )
    .eq("order_id", orderId)
    .maybeSingle();

  if (txError || !tx) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  const serverSupabase = await createServerClient();
  const {
    data: { user },
  } = await serverSupabase.auth.getUser();

  const cookieStore = await cookies();
  const cfCookie = cookieStore.get(`mm_cf_order_${orderId}`)?.value;
  const legacyZapCookie = cookieStore.get(`mm_zap_order_${orderId}`)?.value;

  const isAuthOwner = Boolean(
    tx.buyer_user_id && user?.id && tx.buyer_user_id === user.id
  );
  const isCookieOwner =
    verifyCheckoutTokenHash(cfCookie, tx.checkout_token_hash) ||
    verifyCheckoutTokenHash(legacyZapCookie, tx.checkout_token_hash);

  const authorized = tx.buyer_user_id
    ? isAuthOwner || isCookieOwner
    : isCookieOwner;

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
      error: `Payment ${tx.status}.`,
    });
  }

  if (tx.provider !== "cashfree") {
    return NextResponse.json({
      orderId: tx.order_id,
      status: tx.status,
    });
  }

  const outcome = await verifyAndReconcileCashfreeOrder(admin, tx.order_id);

  if (outcome.status === "paid" && outcome.saleId) {
    await setPurchaseAccessCookie(outcome.saleId);
    const receipt = await loadVerifiedReceipt(admin, tx.order_id);
    return NextResponse.json(
      receipt ?? {
        orderId: tx.order_id,
        status: "paid",
        saleId: outcome.saleId,
        cfOrderId: outcome.cfOrderId ?? null,
        cfPaymentId: outcome.cfPaymentId ?? null,
        utr: outcome.utr ?? null,
      }
    );
  }

  return NextResponse.json({
    orderId: tx.order_id,
    status: outcome.status,
    ...(outcome.attemptFailed ? { attemptFailed: true } : {}),
    ...(outcome.error && (outcome.status === "failed" || outcome.status === "expired" || outcome.attemptFailed)
      ? { error: outcome.error }
      : {}),
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { orderId?: string };
    return handleStatusCheck(body.orderId ?? "");
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const orderId = searchParams.get("orderId") ?? "";
  return handleStatusCheck(orderId);
}
