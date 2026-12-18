import { NextResponse } from "next/server";
import { createClient as createServerClient } from "@/utils/SupabaseServer";
import {
  PRIVATE_ASSETS_BUCKET,
  PUBLIC_IMAGES_BUCKET,
  assertValidZipBuffer,
  buildUniqueStoragePath,
  deleteStorageObject,
  resolveStorageLocation,
  uploadStorageObject,
  validateUploadFile,
  type StorageBucketName,
} from "@/lib/storage/supabaseStorage";

const PRODUCT_ID_RE = /^[a-zA-Z0-9_-]{6,32}$/;

/**
 * Authenticated seller file upload endpoint using the user's Supabase session (RLS-enforced).
 * Private product assets strictly enforce `.zip` archives under 50 MB and can link
 * directly to the seller's `public.products` record when `productId` is supplied.
 */
export async function POST(req: Request) {
  try {
    const supabase = await createServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const kindParam = formData.get("kind");
    const productIdParam = formData.get("productId");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please select a file." }, { status: 400 });
    }

    const productId =
      typeof productIdParam === "string" && productIdParam.trim()
        ? productIdParam.trim()
        : undefined;

    if (productId && !PRODUCT_ID_RE.test(productId)) {
      return NextResponse.json({ error: "Invalid product reference." }, { status: 400 });
    }

    let existingProduct:
      | { id: string; seller_id: string; image_urls: string[] | null }
      | null = null;

    if (productId) {
      const { data: prod, error: prodErr } = await supabase
        .from("products")
        .select("id, seller_id, image_urls")
        .eq("id", productId)
        .maybeSingle();

      if (prodErr || !prod) {
        return NextResponse.json({ error: "Product not found." }, { status: 404 });
      }
      if (prod.seller_id !== user.id) {
        return NextResponse.json({ error: "Forbidden." }, { status: 403 });
      }
      existingProduct = prod as {
        id: string;
        seller_id: string;
        image_urls: string[] | null;
      };
    }

    const kind = kindParam === "image" ? "image" : "asset";
    const bucket: StorageBucketName =
      kind === "image" ? PUBLIC_IMAGES_BUCKET : PRIVATE_ASSETS_BUCKET;

    const { contentType } = validateUploadFile(
      {
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      },
      kind
    );

    const arrayBuffer = await file.arrayBuffer();
    if (kind === "asset") {
      assertValidZipBuffer(arrayBuffer);
    }

    const path = buildUniqueStoragePath(user.id, file.name, productId);

    const uploaded = await uploadStorageObject(supabase, {
      bucket,
      path,
      body: arrayBuffer,
      contentType,
      upsert: false,
    });

    if (existingProduct) {
      if (kind === "asset") {
        const { error: linkError } = await supabase
          .from("products")
          .update({ asset_url: uploaded.reference })
          .eq("id", existingProduct.id)
          .eq("seller_id", user.id);

        if (linkError) {
          await deleteStorageObject(supabase, {
            bucket,
            path: uploaded.path,
          }).catch(() => undefined);
          return NextResponse.json(
            { error: "Unable to link uploaded file to product." },
            { status: 500 }
          );
        }
      } else if (uploaded.publicUrl) {
        const currentImages = Array.isArray(existingProduct.image_urls)
          ? existingProduct.image_urls
          : [];
        const { error: imgLinkError } = await supabase
          .from("products")
          .update({ image_urls: [...currentImages, uploaded.publicUrl] })
          .eq("id", existingProduct.id)
          .eq("seller_id", user.id);

        if (imgLinkError) {
          await deleteStorageObject(supabase, {
            bucket,
            path: uploaded.path,
          }).catch(() => undefined);
          return NextResponse.json(
            { error: "Unable to link uploaded image to product." },
            { status: 500 }
          );
        }
      }
    }

    return NextResponse.json({
      bucket,
      path: uploaded.path,
      reference: uploaded.reference,
      publicUrl: uploaded.publicUrl,
      productId: existingProduct?.id ?? null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    const isClientValidation =
      message.includes("smaller than 50 MB") ||
      message.includes("10 MB or smaller") ||
      message.includes("Only .zip files") ||
      message.includes("Invalid ZIP archive") ||
      message.includes("Unsupported image type") ||
      message.includes("cannot be empty");

    return NextResponse.json(
      {
        error: isClientValidation
          ? message
          : "Unable to upload file right now. Please try again.",
      },
      { status: isClientValidation ? 400 : 500 }
    );
  }
}

/**
 * Authenticated seller file deletion endpoint (RLS enforces `owner = auth.uid()` and path ownership).
 */
export async function DELETE(req: Request) {
  try {
    const supabase = await createServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const body = (await req.json()) as {
      assetUrl?: string;
      bucket?: string;
      productId?: string;
    };
    if (!body.assetUrl) {
      return NextResponse.json({ error: "File reference is required." }, { status: 400 });
    }

    const defaultBucket: StorageBucketName =
      body.bucket === PUBLIC_IMAGES_BUCKET
        ? PUBLIC_IMAGES_BUCKET
        : PRIVATE_ASSETS_BUCKET;

    const location = resolveStorageLocation(body.assetUrl, defaultBucket);

    // Prevent cross-seller deletion attempts even before RLS check
    if (!location.path.startsWith(`${user.id}/`)) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    await deleteStorageObject(supabase, {
      bucket: location.bucket,
      path: location.path,
    });

    if (body.productId && PRODUCT_ID_RE.test(body.productId)) {
      if (location.bucket === PRIVATE_ASSETS_BUCKET) {
        await supabase
          .from("products")
          .update({ asset_url: null })
          .eq("id", body.productId)
          .eq("seller_id", user.id);
      } else {
        const { data: prod } = await supabase
          .from("products")
          .select("image_urls")
          .eq("id", body.productId)
          .eq("seller_id", user.id)
          .maybeSingle();

        if (prod && Array.isArray(prod.image_urls)) {
          const nextImages = prod.image_urls.filter(
            (u: unknown) => typeof u === "string" && u !== body.assetUrl
          );
          await supabase
            .from("products")
            .update({ image_urls: nextImages })
            .eq("id", body.productId)
            .eq("seller_id", user.id);
        }
      }
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "Unable to delete file right now." },
      { status: 500 }
    );
  }
}
