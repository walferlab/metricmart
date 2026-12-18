import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/SupabaseAdmin";
import { createClient as createServerClient } from "@/utils/SupabaseServer";
import {
  IDEMPOTENCY_KEY_RE,
  computeCheckoutPricing,
  createZapUpiOrder,
  generateCheckoutToken,
  generateUniqueOrderId,
  verifyAndReconcileZapUpiOrder,
  verifyCheckoutTokenHash,
} from "@/lib/payments/zapupi";

function resolveAppOrigin(req: Request): string {
  const fwdHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const fwdProto = (req.headers.get("x-forwarded-proto") || "https").split(",")[0].trim();
  const reqOrigin = fwdHost ? `${fwdProto}://${fwdHost}` : new URL(req.url).origin;

  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (!configured) return reqOrigin;

  try {
    const cfgUrl = new URL(configured);
    const reqUrl = new URL(reqOrigin);
    // Avoid 308 redirect loops if env uses apex domain while live traffic is on www.<domain>
    if (reqUrl.hostname === `www.${cfgUrl.hostname}`) {
      return reqOrigin;
    }
  } catch {
    // Fall through to configured origin
  }
  return configured;
}

function resolveWebhookUrl(appOrigin: string): string {
  const configured = process.env.ZAPUPI_WEBHOOK_URL?.trim();
  if (!configured) {
    return `${appOrigin}/api/payments/zapupi/webhook`;
  }
  try {
    const whUrl = new URL(configured);
    const appUrl = new URL(appOrigin);
    // Rewrite apex -> canonical www host if traffic is served on www so ZapUPI doesn't hit 308 redirects
    if (appUrl.hostname === `www.${whUrl.hostname}`) {
      return `${appOrigin}${whUrl.pathname}${whUrl.search}`;
    }
  } catch {
    // Keep configured value
  }
  return configured;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      productId?: string;
      couponCode?: string;
      customerMobile?: string;
      idempotencyKey?: string;
      gaClientId?: string;
    };

    const { productId, couponCode, customerMobile, idempotencyKey, gaClientId } = body;
    const safeGaClientId =
      typeof gaClientId === "string" && /^\d+\.\d+$/.test(gaClientId.trim())
        ? gaClientId.trim()
        : null;

    if (!productId || typeof productId !== "string") {
      return NextResponse.json(
        { error: "Unable to identify selected product." },
        { status: 400 }
      );
    }

    if (
      idempotencyKey !== undefined &&
      (typeof idempotencyKey !== "string" || !IDEMPOTENCY_KEY_RE.test(idempotencyKey))
    ) {
      return NextResponse.json(
        { error: "Please refresh and try again." },
        { status: 400 }
      );
    }

    if (customerMobile && !/^[6-9]\d{9}$/.test(customerMobile.trim())) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit mobile number." },
        { status: 400 }
      );
    }

    // Authenticate buyer session if signed in (storefront also permits guest checkout)
    const serverSupabase = await createServerClient();
    const {
      data: { user },
    } = await serverSupabase.auth.getUser();

    const admin = createAdminClient();
    const cookieStore = await cookies();

    // Authoritative server-side pricing & product validation (never trust browser amounts)
    const pricing = await computeCheckoutPricing(admin, productId, couponCode);

    // 1. Idempotency reuse & uncertain-timeout reconciliation
    if (idempotencyKey) {
      const { data: existing } = await admin
        .from("payment_transactions")
        .select(
          "id, order_id, product_id, buyer_user_id, checkout_token_hash, expected_amount, status, sale_id, payment_url, provider_pay_id, expires_at"
        )
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();

      if (existing) {
        const isAuthOwner = Boolean(
          existing.buyer_user_id && user?.id && existing.buyer_user_id === user.id
        );
        const existingCookie = cookieStore.get(
          `mm_zap_order_${existing.order_id}`
        )?.value;
        const isCookieOwner = verifyCheckoutTokenHash(
          existingCookie,
          existing.checkout_token_hash
        );

        if (!isAuthOwner && !isCookieOwner) {
          return NextResponse.json(
            { error: "Please refresh and try again." },
            { status: 409 }
          );
        }

        if (existing.status === "paid" && existing.sale_id) {
          cookieStore.set(`purchase_${existing.sale_id}`, existing.sale_id, {
            httpOnly: true,
            sameSite: "strict",
            secure: process.env.NODE_ENV === "production",
            maxAge: 3600,
            path: "/",
          });
          return NextResponse.json({
            orderId: existing.order_id,
            status: "paid",
            saleId: existing.sale_id,
            amount: pricing.finalAmount,
            currency: "INR",
            productTitle: pricing.product.title,
            basePrice: pricing.basePrice,
            productDiscount:
              pricing.productDiscountPct > 0 ? pricing.productDiscountPct : null,
            priceAfterProductDiscount: pricing.priceAfterProductDiscount,
            coupon: pricing.couponApplied,
          });
        }

        if (existing.status === "processing") {
          // Previous upstream call timed out with uncertain outcome: reconcile first
          const reconciled = await verifyAndReconcileZapUpiOrder(
            admin,
            existing.order_id
          );
          if (reconciled.status === "paid" && reconciled.saleId) {
            cookieStore.set(`purchase_${reconciled.saleId}`, reconciled.saleId, {
              httpOnly: true,
              sameSite: "strict",
              secure: process.env.NODE_ENV === "production",
              maxAge: 3600,
              path: "/",
            });
            return NextResponse.json({
              orderId: existing.order_id,
              status: "paid",
              saleId: reconciled.saleId,
              amount: pricing.finalAmount,
              currency: "INR",
              productTitle: pricing.product.title,
              basePrice: pricing.basePrice,
              productDiscount:
                pricing.productDiscountPct > 0
                  ? pricing.productDiscountPct
                  : null,
              priceAfterProductDiscount: pricing.priceAfterProductDiscount,
              coupon: pricing.couponApplied,
            });
          }
        }

        if (
          existing.status === "pending" &&
          (existing.payment_url || existing.provider_pay_id) &&
          new Date(existing.expires_at).getTime() > Date.now()
        ) {
          return NextResponse.json({
            orderId: existing.order_id,
            status: "pending",
            paymentUrl: existing.payment_url,
            payId: existing.provider_pay_id,
            upiButton: null,
            paymentImageUrl: null,
            amount: pricing.finalAmount,
            currency: "INR",
            productTitle: pricing.product.title,
            basePrice: pricing.basePrice,
            productDiscount:
              pricing.productDiscountPct > 0 ? pricing.productDiscountPct : null,
            priceAfterProductDiscount: pricing.priceAfterProductDiscount,
            coupon: pricing.couponApplied,
          });
        }

        // Release idempotency_key from terminal failed/expired attempt so a user retry succeeds
        if (existing.status === "failed" || existing.status === "expired") {
          await admin
            .from("payment_transactions")
            .update({
              idempotency_key: null,
              updated_at: new Date().toISOString(),
            })
            .eq("id", existing.id);
        }
      }
    }

    const orderId = generateUniqueOrderId();
    const { rawToken, tokenHash } = generateCheckoutToken();

    const appOrigin = resolveAppOrigin(req);
    // Keep redirectUrl free of query parameters so ZapUPI's `?order_id=XXX&utr=YYY` append parses cleanly
    const redirectUrl = `${appOrigin}/a/${encodeURIComponent(pricing.product.id)}`;
    const webhookUrlOverride = resolveWebhookUrl(appOrigin);

    // 2. Persist pending transaction BEFORE contacting ZapUPI
    const { error: insertError } = await admin
      .from("payment_transactions")
      .insert({
        order_id: orderId,
        idempotency_key: idempotencyKey ?? null,
        transaction_type: "product_purchase",
        provider: "zapupi",
        product_id: pricing.product.id,
        seller_id: pricing.product.seller_id,
        buyer_user_id: user?.id ?? null,
        checkout_token_hash: tokenHash,
        coupon_code: pricing.couponApplied?.code ?? null,
        base_amount: pricing.basePrice,
        discount_amount: pricing.discountAmount,
        expected_amount: pricing.finalAmount,
        currency: "INR",
        status: "pending",
        ga_client_id: safeGaClientId,
      });

    if (insertError) {
      return NextResponse.json(
        { error: "Unable to start payment right now. Please try again." },
        { status: 500 }
      );
    }

    // Bind checkout cookie immediately so even on timeout reconciliation works for this buyer
    cookieStore.set(`mm_zap_order_${orderId}`, rawToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 3600,
      path: "/",
    });

    // 3. Call ZapUPI server-side API
    let zapOrder;
    try {
      zapOrder = await createZapUpiOrder({
        orderId,
        amount: pricing.finalAmount,
        remark: `Product ${pricing.product.id}`,
        customerMobile: customerMobile?.trim() || undefined,
        redirectUrl,
        webhookUrlOverride,
        timeoutMs: 8000,
      });
    } catch (upstreamErr: unknown) {
      const e = upstreamErr as Error & {
        isUncertainOutcome?: boolean;
        raw?: Record<string, unknown>;
      };
      const msg = e.message || "ZapUPI order creation failed";
      const createDiag = e.raw ?? { message: msg };

      await admin
        .from("payment_transactions")
        .update({
          raw_create_response: createDiag,
          updated_at: new Date().toISOString(),
        })
        .eq("order_id", orderId);

      if (e.isUncertainOutcome) {
        // Timeout / 5xx: move to `processing` so reconciliation checks ZapUPI before retry
        await admin.rpc("mark_zapupi_transaction_state", {
          p_order_id: orderId,
          p_target_status: "processing",
          p_reason: `Uncertain create-order outcome: ${msg}`,
          p_provider_txn_id: null,
          p_provider_environment: null,
          p_raw_response: e.raw ?? null,
        });
        return NextResponse.json(
          {
            error: "Payment confirmation is taking longer than expected. Checking status...",
            orderId,
            needsReconcile: true,
          },
          { status: 408 }
        );
      }

      // Deterministic failure: mark failed immediately so it can never be fulfilled
      await admin.rpc("mark_zapupi_transaction_state", {
        p_order_id: orderId,
        p_target_status: "failed",
        p_reason: msg,
        p_provider_txn_id: null,
        p_provider_environment: null,
        p_raw_response: e.raw ?? null,
      });

      // Use 422 (not 502) and return a generic message without internal gateway details
      return NextResponse.json(
        { error: "Unable to start payment right now. Please try again shortly." },
        { status: 422 }
      );
    }

    await admin
      .from("payment_transactions")
      .update({
        payment_url: zapOrder.paymentUrl,
        provider_pay_id: zapOrder.payId,
        raw_create_response: zapOrder.raw,
        updated_at: new Date().toISOString(),
      })
      .eq("order_id", orderId);

    return NextResponse.json({
      orderId,
      status: "pending",
      paymentUrl: zapOrder.paymentUrl,
      payId: zapOrder.payId,
      upiButton: zapOrder.upiButton,
      paymentImageUrl: zapOrder.paymentImageUrl,
      amount: pricing.finalAmount,
      currency: "INR",
      productTitle: pricing.product.title,
      basePrice: pricing.basePrice,
      productDiscount:
        pricing.productDiscountPct > 0 ? pricing.productDiscountPct : null,
      priceAfterProductDiscount: pricing.priceAfterProductDiscount,
      coupon: pricing.couponApplied,
    });
  } catch (err: unknown) {
    const e = err as Error & { status?: number };
    const status = e.status ?? 500;
    if (status < 500) {
      return NextResponse.json({ error: e.message }, { status });
    }
    return NextResponse.json(
      { error: "Unable to start payment right now. Please try again." },
      { status: 500 }
    );
  }
}
