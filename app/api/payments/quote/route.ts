import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/SupabaseAdmin";
import { computeCheckoutPricing } from "@/lib/payments/cashfree";

/**
 * Computes authoritative bill breakdown (and validates coupons) without creating
 * an upstream Cashfree order until the buyer clicks Pay.
 */
export async function POST(req: Request) {
  try {
    const { productId, couponCode, customAmount } = (await req.json()) as {
      productId?: string;
      couponCode?: string;
      customAmount?: number | null;
    };

    if (!productId || typeof productId !== "string") {
      return NextResponse.json(
        { error: "Product ID is required" },
        { status: 400 }
      );
    }

    if (
      customAmount !== undefined &&
      customAmount !== null &&
      (typeof customAmount !== "number" || !Number.isFinite(customAmount))
    ) {
      return NextResponse.json(
        { error: "Enter a valid amount." },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const pricing = await computeCheckoutPricing(
      admin,
      productId,
      couponCode,
      customAmount
    );

    return NextResponse.json({
      amount: pricing.finalAmount,
      currency: "INR",
      productTitle: pricing.product.title,
      pricingType: pricing.pricingType,
      minPrice: pricing.minPrice,
      suggestedPrice: pricing.suggestedPrice,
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
      { error: "Unable to calculate total right now." },
      { status: 500 }
    );
  }
}
