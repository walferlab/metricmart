import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/SupabaseAdmin";
import { createClient as createServerClient } from "@/utils/SupabaseServer";
import {
  createPrivateSignedDownloadUrl,
  getPrivateAssetMetadata,
} from "@/lib/storage/supabaseStorage";

const ID_RE = /^[a-zA-Z0-9]{11}$/;

async function authorizeAndLoadProduct(saleId: string): Promise<{
  assetUrl: string;
  productTitle: string;
  orderId: string | null;
  paymentProvider: string | null;
}> {
  const cookieStore = await cookies();
  const purchaseCookie = cookieStore.get(`purchase_${saleId}`);
  const hasValidCookie = Boolean(
    purchaseCookie && purchaseCookie.value === saleId
  );

  const admin = createAdminClient();

  if (!hasValidCookie) {
    const serverSupabase = await createServerClient();
    const {
      data: { user },
    } = await serverSupabase.auth.getUser();

    if (!user) {
      throw Object.assign(new Error("Unauthorized"), { status: 403 });
    }

    const { data: ownedTx } = await admin
      .from("payment_transactions")
      .select("id")
      .eq("sale_id", saleId)
      .eq("buyer_user_id", user.id)
      .eq("status", "paid")
      .maybeSingle();

    if (!ownedTx) {
      throw Object.assign(new Error("Unauthorized"), { status: 403 });
    }
  }

  const { data: sale, error: saleError } = await admin
    .from("sales")
    .select(
      "product_id, status, payment_provider, provider_order_id, razorpay_payment_id"
    )
    .eq("id", saleId)
    .single();

  if (saleError || !sale) {
    throw Object.assign(new Error("Sale not found"), { status: 404 });
  }

  if (sale.status !== "completed") {
    throw Object.assign(new Error("Payment not completed"), { status: 402 });
  }

  const { data: product, error: productError } = await admin
    .from("products")
    .select("asset_url, title")
    .eq("id", sale.product_id)
    .single();

  if (productError || !product || !product.asset_url) {
    throw Object.assign(new Error("Product file not available"), { status: 404 });
  }

  return {
    assetUrl: product.asset_url,
    productTitle: product.title ?? "download",
    orderId: sale.provider_order_id ?? sale.razorpay_payment_id ?? null,
    paymentProvider: sale.payment_provider ?? null,
  };
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const saleId = searchParams.get("saleId");
    const info = searchParams.get("info") === "1";

    if (!saleId || !ID_RE.test(saleId)) {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }

    let authorized: {
      assetUrl: string;
      productTitle: string;
      orderId: string | null;
      paymentProvider: string | null;
    };
    try {
      authorized = await authorizeAndLoadProduct(saleId);
    } catch (err: unknown) {
      const e = err as Error & { status?: number };
      const authStatus = e.status ?? 403;
      const safeMsg =
        authStatus === 404
          ? "File is currently unavailable."
          : authStatus === 402
            ? "Payment is required before downloading."
            : "You do not have access to this file.";
      return NextResponse.json({ error: safeMsg }, { status: authStatus });
    }

    const admin = createAdminClient();

    if (info) {
      const metadata = await getPrivateAssetMetadata(
        admin,
        authorized.assetUrl,
        authorized.productTitle
      );
      return NextResponse.json({
        ...metadata,
        orderId: authorized.orderId,
        paymentProvider: authorized.paymentProvider,
      });
    }

    const { downloadUrl, fileName } = await createPrivateSignedDownloadUrl(admin, {
      assetUrl: authorized.assetUrl,
      productTitle: authorized.productTitle,
      expiresInSeconds: 3600,
    });

    return NextResponse.json({
      downloadUrl,
      fileName,
    });
  } catch (err: unknown) {
    const e = err as Error & { status?: number };
    const status = e.status ?? 500;
    if (status === 404 || status === 400) {
      return NextResponse.json(
        { error: "File is currently unavailable." },
        { status }
      );
    }
    return NextResponse.json(
      { error: "Unable to prepare your download right now." },
      { status: 500 }
    );
  }
}
