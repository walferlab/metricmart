import { NextResponse } from "next/server";
import { createClient as createServerClient } from "@/utils/SupabaseServer";
import {
  PRIVATE_ASSETS_BUCKET,
  PUBLIC_IMAGES_BUCKET,
  buildUniqueStoragePath,
  deleteStorageObject,
  resolveStorageLocation,
  uploadStorageObject,
  validateUploadFile,
  type StorageBucketName,
} from "@/lib/storage/supabaseStorage";

/**
 * Authenticated seller file upload endpoint using the user's Supabase session (RLS-enforced).
 */
export async function POST(req: Request) {
  try {
    const supabase = await createServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const kindParam = formData.get("kind");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "File is required" }, { status: 400 });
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

    const path = buildUniqueStoragePath(user.id, file.name);
    const arrayBuffer = await file.arrayBuffer();

    const uploaded = await uploadStorageObject(supabase, {
      bucket,
      path,
      body: arrayBuffer,
      contentType,
      upsert: false,
    });

    return NextResponse.json({
      bucket,
      path: uploaded.path,
      reference: uploaded.reference,
      publicUrl: uploaded.publicUrl,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload failed";
    const status = message.includes("Unsupported") || message.includes("exceeds") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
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
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const body = (await req.json()) as { assetUrl?: string; bucket?: string };
    if (!body.assetUrl) {
      return NextResponse.json({ error: "assetUrl is required" }, { status: 400 });
    }

    const defaultBucket: StorageBucketName =
      body.bucket === PUBLIC_IMAGES_BUCKET
        ? PUBLIC_IMAGES_BUCKET
        : PRIVATE_ASSETS_BUCKET;

    const location = resolveStorageLocation(body.assetUrl, defaultBucket);

    // Prevent cross-seller deletion attempts even before RLS check
    if (!location.path.startsWith(`${user.id}/`)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await deleteStorageObject(supabase, {
      bucket: location.bucket,
      path: location.path,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Delete failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
