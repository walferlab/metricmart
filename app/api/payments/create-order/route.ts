import { createHash } from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/SupabaseAdmin";
import { createClient as createServerClient } from "@/utils/SupabaseServer";
import {
  IDEMPOTENCY_KEY_RE,
  INDIAN_MOBILE_RE,
  computeCheckoutPricing,
  createCashfreeOrder,
  generateCheckoutToken,
  generateUniqueOrderId,
  getCashfreePublicMode,
  verifyAndReconcileCashfreeOrder,
  verifyCheckoutTokenHash,
} from "@/lib/payments/cashfree";

function resolveAppOrigin(req: Request): string {
  const fwdHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const fwdProto = (req.headers.get("x-forwarded-proto") || "https")
    .split(",")[0]
    .trim();
  const reqOrigin = fwdHost ? `${fwdProto}://${fwdHost}` : new URL(req.url).origin;

  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (!configured) return reqOrigin;

  try {
    const cfgUrl = new URL(configured);
    const reqUrl = new URL(reqOrigin);
    if (reqUrl.hostname === `www.${cfgUrl.hostname}`) {
      return reqOrigin;
    }
  } catch {
    // Keep configured fallback
  }
  return configured;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      productId?: string;
      couponCode?: string | null;
      customAmount?: number | null;
      customerMobile?: string;
      idempotencyKey?: string;
      gaClientId?: string;
    };

    const {
      productId,
      couponCode,
      customAmount,
      customerMobile,
      idempotencyKey,
      gaClientId,
    } = body;

    if (
      customAmount !== undefined &&
      customAmount !== null &&
      (typeof customAmount !== "number" || !Number.isFinite(customAmount))
    ) {
      return NextResponse.json(
        { error: "Enter a valid amount to continue." },
        { status: 400 }
      );
    }

    if (!productId || typeof productId !== "string") {
      return NextResponse.json(
        { error: "Unable to identify selected product." },
        { status: 400 }
      );
    }

    if (
      idempotencyKey !== undefined &&
      (typeof idempotencyKey !== "string" ||
        !IDEMPOTENCY_KEY_RE.test(idempotencyKey))
    ) {
      return NextResponse.json(
        { error: "Please refresh and try again." },
        { status: 400 }
      );
    }

    const cleanMobile =
      typeof customerMobile === "string"
        ? customerMobile.replace(/\D/g, "").slice(-10)
        : "";
    if (!INDIAN_MOBILE_RE.test(cleanMobile)) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit mobile number to continue." },
        { status: 400 }
      );
    }

    const safeGaClientId =
      typeof gaClientId === "string" && /^\d+\.\d+$/.test(gaClientId.trim())
        ? gaClientId.trim()
        : null;

    // Authenticate buyer session if signed in (storefront permits guest checkout via HTTP-only cookies)
    const serverSupabase = await createServerClient();
    const {
      data: { user },
    } = await serverSupabase.auth.getUser();

    const admin = createAdminClient();
    const cookieStore = await cookies();
    const cashfreeMode = getCashfreePublicMode();

    // Authoritative server-side pricing & product validation (never trust browser amounts for fixed items)
    const pricing = await computeCheckoutPricing(
      admin,
      productId,
      couponCode,
      customAmount
    );

    // 1. Idempotency reuse & uncertain-timeout reconciliation
    if (idempotencyKey) {
      const { data: existing } = await admin
        .from("payment_transactions")
        .select(
          "id, order_id, cf_order_id, payment_session_id, product_id, buyer_user_id, checkout_token_hash, expected_amount, status, sale_id, expires_at, provider"
        )
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();

      if (existing) {
        const isAuthOwner = Boolean(
          existing.buyer_user_id && user?.id && existing.buyer_user_id === user.id
        );
        const existingCookie = cookieStore.get(
          `mm_cf_order_${existing.order_id}`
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
            cashfreeMode,
            amount: Number(existing.expected_amount ?? pricing.finalAmount),
            currency: "INR",
            productTitle: pricing.product.title,
            basePrice: pricing.basePrice,
            productDiscount:
              pricing.productDiscountPct > 0 ? pricing.productDiscountPct : null,
            priceAfterProductDiscount: pricing.priceAfterProductDiscount,
            coupon: pricing.couponApplied,
          });
        }

        if (existing.status === "processing" && existing.provider === "cashfree") {
          const reconciled = await verifyAndReconcileCashfreeOrder(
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
              cashfreeMode,
              amount: Number(existing.expected_amount ?? pricing.finalAmount),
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
          existing.provider === "cashfree" &&
          existing.payment_session_id &&
          new Date(existing.expires_at).getTime() > Date.now() &&
          Math.abs(Number(existing.expected_amount) - pricing.finalAmount) <= 0.01
        ) {
          return NextResponse.json({
            orderId: existing.order_id,
            cfOrderId: existing.cf_order_id,
            paymentSessionId: existing.payment_session_id,
            cashfreeMode,
            status: "pending",
            amount: Number(existing.expected_amount ?? pricing.finalAmount),
            currency: "INR",
            productTitle: pricing.product.title,
            pricingType: pricing.pricingType,
            basePrice: pricing.basePrice,
            productDiscount:
              pricing.productDiscountPct > 0 ? pricing.productDiscountPct : null,
            priceAfterProductDiscount: pricing.priceAfterProductDiscount,
            coupon: pricing.couponApplied,
          });
        }

        // Release idempotency_key from terminal failed/expired attempt or changed PWYW amount
        if (
          existing.status === "failed" ||
          existing.status === "expired" ||
          (existing.status === "pending" &&
            Math.abs(Number(existing.expected_amount) - pricing.finalAmount) > 0.01)
        ) {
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
    const customerId =
      user?.id ||
      `guest_${createHash("sha256").update(rawToken).digest("hex").slice(0, 20)}`;

    const appOrigin = resolveAppOrigin(req);
    const returnUrl = `${appOrigin}/a/${encodeURIComponent(
      pricing.product.id
    )}?order_id={order_id}`;
    const notifyUrl = `${appOrigin}/api/webhooks/cashfree`;

    // 2. Persist pending transaction BEFORE contacting Cashfree
    const { error: insertError } = await admin
      .from("payment_transactions")
      .insert({
        order_id: orderId,
        idempotency_key: idempotencyKey ?? null,
        transaction_type: "product_purchase",
        provider: "cashfree",
        product_id: pricing.product.id,
        seller_id: pricing.product.seller_id,
        buyer_user_id: user?.id ?? null,
        customer_phone: cleanMobile,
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
    cookieStore.set(`mm_cf_order_${orderId}`, rawToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 3600,
      path: "/",
    });

    // 3. Create Cashfree PG Order server-side
    let cfOrder;
    try {
      cfOrder = await createCashfreeOrder({
        orderId,
        amount: pricing.finalAmount,
        customerId,
        customerPhone: cleanMobile,
        customerEmail: user?.email ?? null,
        returnUrl,
        notifyUrl,
        orderNote: `Metricmart order ${orderId} - ${pricing.product.title}`,
        orderTags: {
          product_id: pricing.product.id,
          transaction_type: "product_purchase",
        },
        idempotencyKey,
        timeoutMs: 8000,
      });
    } catch (upstreamErr: unknown) {
      const e = upstreamErr as Error & {
        isUncertainOutcome?: boolean;
        raw?: Record<string, unknown>;
      };
      const msg = e.message || "Cashfree order creation failed";
      const createDiag = e.raw ?? { message: msg };

      await admin
        .from("payment_transactions")
        .update({
          raw_create_response: createDiag,
          updated_at: new Date().toISOString(),
        })
        .eq("order_id", orderId);

      if (e.isUncertainOutcome) {
        await admin.rpc("mark_payment_transaction_state", {
          p_order_id: orderId,
          p_target_status: "processing",
          p_reason: `Uncertain create-order outcome: ${msg}`,
          p_cf_order_id: null,
          p_provider_txn_id: null,
          p_provider_environment: cashfreeMode,
          p_raw_response: createDiag,
        });
        return NextResponse.json(
          {
            error:
              "Payment session is taking longer than expected. Checking status...",
            orderId,
            needsReconcile: true,
          },
          { status: 408 }
        );
      }

      await admin.rpc("mark_payment_transaction_state", {
        p_order_id: orderId,
        p_target_status: "failed",
        p_reason: msg,
        p_cf_order_id: null,
        p_provider_txn_id: null,
        p_provider_environment: cashfreeMode,
        p_raw_response: createDiag,
      });

      return NextResponse.json(
        { error: "Unable to start payment right now. Please try again shortly." },
        { status: 422 }
      );
    }

    await admin
      .from("payment_transactions")
      .update({
        cf_order_id: cfOrder.cfOrderId,
        payment_session_id: cfOrder.paymentSessionId,
        provider_environment: cashfreeMode,
        raw_create_response: cfOrder.raw,
        updated_at: new Date().toISOString(),
      })
      .eq("order_id", orderId);

    return NextResponse.json({
      orderId,
      cfOrderId: cfOrder.cfOrderId,
      paymentSessionId: cfOrder.paymentSessionId,
      cashfreeMode,
      status: "pending",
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
