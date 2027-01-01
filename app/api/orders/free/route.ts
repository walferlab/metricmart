import { createHash, randomBytes } from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/SupabaseAdmin";
import {
  checkRateLimit,
  getClientIpHash,
  getUserAgentHash,
  isSameOriginRequest,
} from "@/lib/security/requestGuard";
import { verifyCheckoutTokenHash } from "@/lib/payments/cashfree";

const PRODUCT_ID_RE = /^[A-Za-z0-9_-]{3,64}$/;
const FREE_ORDER_ID_RE = /^MMF[A-Z0-9]{12,40}$/;

function generateFreeOrderId(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = randomBytes(8).toString("hex").toUpperCase();
  return `MMF${ts}${rand}`;
}

/**
 * Creates (or reuses for the same buyer session) a real verified free product order.
 * Strictly server-validated: accepts ONLY { productId }, ignores any client price/free flags.
 */
export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { error: "Request blocked for security reasons." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const productId =
    body && typeof body === "object" && "productId" in body
      ? (body as { productId?: unknown }).productId
      : null;

  if (typeof productId !== "string" || !PRODUCT_ID_RE.test(productId.trim())) {
    return NextResponse.json(
      { error: "Unable to identify the selected product." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const safeProductId = productId.trim();
  const ipHash = getClientIpHash(req);
  const uaHash = getUserAgentHash(req);

  const limit = checkRateLimit(`free_order:${ipHash}`, 20, 10 * 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a few minutes and try again." },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(limit.retryAfterSec),
        },
      }
    );
  }

  try {
    const admin = createAdminClient();
    const { data: product, error: productError } = await admin
      .from("products")
      .select("id, title, price, pricing_type, status, is_live, asset_url")
      .eq("id", safeProductId)
      .maybeSingle();

    if (
      productError ||
      !product ||
      product.is_live !== true ||
      product.status === "draft"
    ) {
      return NextResponse.json(
        { error: "This product is not available." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const authoritativePrice = Number(product.price);
    const pricingType =
      typeof product.pricing_type === "string"
        ? product.pricing_type.trim().toLowerCase()
        : null;

    const hasPositivePrice =
      Number.isFinite(authoritativePrice) && authoritativePrice > 0;
    const isAuthoritativelyFree =
      !hasPositivePrice &&
      (pricingType === "free" ||
        pricingType === "pay_what_you_want" ||
        ((pricingType === null || pricingType === "") &&
          Number.isFinite(authoritativePrice) &&
          authoritativePrice === 0));

    if (!isAuthoritativelyFree) {
      return NextResponse.json(
        { error: "This product requires payment before downloading." },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!product.asset_url || typeof product.asset_url !== "string") {
      return NextResponse.json(
        { error: "File is currently unavailable." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const cookieStore = await cookies();
    const existingCookies = cookieStore
      .getAll()
      .filter((c) => c.name.startsWith("mm_free_order_"))
      .map((c) => ({
        id: c.name.slice("mm_free_order_".length),
        token: c.value,
      }))
      .filter((entry) => FREE_ORDER_ID_RE.test(entry.id) && Boolean(entry.token));

    if (existingCookies.length > 0) {
      const { data: existingRows, error: exErr } = await admin
        .from("free_orders")
        .select("id, claim_token_hash")
        .eq("product_id", product.id)
        .in(
          "id",
          existingCookies.map((e) => e.id)
        );

      if (!exErr && existingRows) {
        for (const row of existingRows) {
          const matched = existingCookies.find((e) => e.id === row.id);
          if (
            matched &&
            verifyCheckoutTokenHash(matched.token, row.claim_token_hash)
          ) {
            return NextResponse.json(
              { orderId: String(row.id), productId: product.id, isFree: true },
              { status: 200, headers: { "Cache-Control": "no-store" } }
            );
          }
        }
      }
    }

    const newOrderId = generateFreeOrderId();
    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");

    const { error: insertError } = await admin.from("free_orders").insert({
      id: newOrderId,
      product_id: product.id,
      claim_token_hash: tokenHash,
      ip_hash: ipHash,
      user_agent_hash: uaHash,
    });

    if (insertError) {
      console.error("[orders/free] insert failed:", insertError.code, insertError.message);
      return NextResponse.json(
        { error: "Unable to complete your free order right now. Please try again." },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }

    cookieStore.set(`mm_free_order_${newOrderId}`, rawToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 365,
      path: "/",
    });

    return NextResponse.json(
      { orderId: newOrderId, productId: product.id, isFree: true },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[orders/free] unexpected error:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "Unable to complete your free order right now." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
