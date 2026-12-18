import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/SupabaseAdmin";
import { computeCheckoutPricing } from "@/lib/payments/zapupi";

/**
 * Computes authoritative bill breakdown (and validates coupons) without creating
 * an upstream ZapUPI order until the user clicks Pay.
 */
export async function POST(req: Request) {
  try {
    const { productId, couponCode } = (await req.json()) as {
      productId?: string;
      couponCode?: string;
    };

    if (!productId) {
      return NextResponse.json(
        { error: "Product ID is required" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const pricing = await computeCheckoutPricing(admin, productId, couponCode);

    return NextResponse.json({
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
    console.error("[zapupi/quote] Error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
