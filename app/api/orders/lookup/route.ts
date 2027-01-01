import { createHash, randomBytes } from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/SupabaseAdmin";
import {
  checkRateLimit,
  getClientIpHash,
  isSameOriginRequest,
} from "@/lib/security/requestGuard";
import { INDIAN_MOBILE_RE, ORDER_ID_RE } from "@/lib/payments/cashfree";

/**
 * Privacy-safe order recovery: requires BOTH exact Order ID and matching
 * 10-digit checkout phone number so no one can enumerate another buyer's orders.
 */
export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { error: "Request blocked for security reasons." },
      { status: 403 }
    );
  }

  const ipHash = getClientIpHash(req);
  const limit = checkRateLimit(`order_lookup:${ipHash}`, 10, 15 * 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many lookup attempts. Please wait a few minutes and try again." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
    );
  }

  let body: { orderId?: unknown; phone?: unknown };
  try {
    body = (await req.json()) as { orderId?: unknown; phone?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const orderId =
    typeof body.orderId === "string" ? body.orderId.trim().toUpperCase() : "";
  const phone =
    typeof body.phone === "string"
      ? body.phone.replace(/\D/g, "").slice(-10)
      : "";

  if (!ORDER_ID_RE.test(orderId) || !INDIAN_MOBILE_RE.test(phone)) {
    return NextResponse.json(
      { error: "Enter a valid Order ID and the 10-digit phone number used at checkout." },
      { status: 400 }
    );
  }

  try {
    const admin = createAdminClient();
    const { data: tx } = await admin
      .from("payment_transactions")
      .select("id, order_id, customer_phone, sale_id, status")
      .eq("order_id", orderId)
      .maybeSingle();

    const storedPhone =
      typeof tx?.customer_phone === "string"
        ? tx.customer_phone.replace(/\D/g, "").slice(-10)
        : "";

    if (!tx || !storedPhone || storedPhone !== phone) {
      return NextResponse.json(
        { error: "No matching order found. Double-check your Order ID and phone number." },
        { status: 404 }
      );
    }

    // Rotate checkout token bound strictly to this verified recovery session
    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");

    await admin
      .from("payment_transactions")
      .update({
        checkout_token_hash: tokenHash,
        updated_at: new Date().toISOString(),
      })
      .eq("id", tx.id);

    const cookieStore = await cookies();
    cookieStore.set(`mm_cf_order_${tx.order_id}`, rawToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 30,
      path: "/",
    });

    if (tx.status === "paid" && tx.sale_id) {
      cookieStore.set(`purchase_${tx.sale_id}`, String(tx.sale_id), {
        httpOnly: true,
        sameSite: "strict",
        secure: process.env.NODE_ENV === "production",
        maxAge: 3600,
        path: "/",
      });
    }

    return NextResponse.json({ ok: true, orderId: String(tx.order_id) });
  } catch {
    return NextResponse.json(
      { error: "Unable to restore your order right now." },
      { status: 500 }
    );
  }
}
