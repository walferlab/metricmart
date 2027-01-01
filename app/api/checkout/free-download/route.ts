import { createHash, randomBytes } from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/SupabaseAdmin";
import { createPrivateSignedDownloadUrl } from "@/lib/storage/supabaseStorage";
import {
  checkRateLimit,
  getClientIpHash,
  getUserAgentHash,
  isSameOriginRequest,
} from "@/lib/security/requestGuard";
import { verifyCheckoutTokenHash } from "@/lib/payments/cashfree";

const PRODUCT_ID_RE = /^[A-Za-z0-9_-]{3,64}$/;
const FREE_ORDER_ID_RE = /^MMF[A-Z0-9]{12,40}$/;
const IP_WINDOW_MS = 10 * 60_000;
const IP_MAX_DOWNLOADS = 20;
const IP_PRODUCT_MAX_DOWNLOADS = 8;

function generateFreeOrderId(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = randomBytes(8).toString("hex").toUpperCase();
  return `MMF${ts}${rand}`;
}

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { error: "Request blocked for security reasons." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  // Extract ONLY productId. Ignore any price, discount, pricing_type, isFree,
  // seller_id, or asset_url fields sent by the browser.
  const productId =
    rawBody && typeof rawBody === "object" && "productId" in rawBody
      ? (rawBody as { productId?: unknown }).productId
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

  const globalLimit = checkRateLimit(
    `free_dl:${ipHash}`,
    IP_MAX_DOWNLOADS,
    IP_WINDOW_MS
  );
  if (!globalLimit.allowed) {
    return NextResponse.json(
      { error: "Too many download requests. Please wait a few minutes and try again." },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(globalLimit.retryAfterSec),
        },
      }
    );
  }

  const productLimit = checkRateLimit(
    `free_dl:${ipHash}:${safeProductId}`,
    IP_PRODUCT_MAX_DOWNLOADS,
    IP_WINDOW_MS
  );
  if (!productLimit.allowed) {
    return NextResponse.json(
      { error: "Please wait a few minutes before downloading this file again." },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(productLimit.retryAfterSec),
        },
      }
    );
  }

  try {
    const admin = createAdminClient();

    // Authoritative lookup from database — never trust client values.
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

    // Fail-closed rule: direct download allowed ONLY for authoritative free listings
    // (or pay-what-you-want items whose DB minimum price is ₹0).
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

    // Create or reuse a verified free order record so it appears in /orders
    // and enables one anonymized verified-buyer review.
    const cookieStore = await cookies();
    let freeOrderId: string | null = null;
    try {
      const existingCookies = cookieStore
        .getAll()
        .filter((c) => c.name.startsWith("mm_free_order_"))
        .map((c) => ({
          id: c.name.slice("mm_free_order_".length),
          token: c.value,
        }))
        .filter((entry) => FREE_ORDER_ID_RE.test(entry.id) && Boolean(entry.token));

      if (existingCookies.length > 0) {
        const { data: existingRows } = await admin
          .from("free_orders")
          .select("id, claim_token_hash")
          .eq("product_id", product.id)
          .in(
            "id",
            existingCookies.map((e) => e.id)
          );

        for (const row of existingRows ?? []) {
          const matched = existingCookies.find((e) => e.id === row.id);
          if (matched && verifyCheckoutTokenHash(matched.token, row.claim_token_hash)) {
            freeOrderId = String(row.id);
            break;
          }
        }
      }

      if (!freeOrderId) {
        const newOrderId = generateFreeOrderId();
        const rawToken = randomBytes(32).toString("hex");
        const tokenHash = createHash("sha256").update(rawToken).digest("hex");

        const { error: claimErr } = await admin.from("free_orders").insert({
          id: newOrderId,
          product_id: product.id,
          claim_token_hash: tokenHash,
          ip_hash: ipHash,
          user_agent_hash: uaHash,
        });

        if (!claimErr) {
          freeOrderId = newOrderId;
          cookieStore.set(`mm_free_order_${newOrderId}`, rawToken, {
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production",
            maxAge: 60 * 60 * 24 * 365,
            path: "/",
          });
        }
      }
    } catch {
      // Non-fatal if free_orders migration has not been run yet
    }

    // Short-lived signed URL (5 minutes) — never exposes raw storage path.
    const { downloadUrl, fileName } = await createPrivateSignedDownloadUrl(
      admin,
      {
        assetUrl: product.asset_url,
        productTitle: product.title ?? "download",
        expiresInSeconds: 300,
      }
    );

    // Non-fatal anonymized download audit log
    void admin
      .from("free_download_events")
      .insert({
        product_id: product.id,
        ip_hash: ipHash,
        user_agent_hash: uaHash,
      })
      .then(() => undefined, () => undefined);

    return NextResponse.json(
      { downloadUrl, fileName, orderId: freeOrderId },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: unknown) {
    const status =
      typeof err === "object" && err !== null && "status" in err
        ? Number((err as { status?: number }).status)
        : 500;

    if (status === 404) {
      return NextResponse.json(
        { error: "File is currently unavailable." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { error: "Unable to prepare your download right now." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
