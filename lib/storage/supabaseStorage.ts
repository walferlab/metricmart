import { randomUUID } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export const PRIVATE_ASSETS_BUCKET = "product-assets";
export const PUBLIC_IMAGES_BUCKET = "product-images";

export const MAX_PRIVATE_ASSET_BYTES = 50 * 1024 * 1024; // Strictly < 50 MB
export const MAX_PUBLIC_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_ASSET_MIME_TYPES = new Set([
  "application/zip",
  "application/x-zip-compressed",
  "multipart/x-zip",
  "application/octet-stream",
]);

const ALLOWED_ASSET_EXTENSIONS = new Set(["zip"]);

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const ALLOWED_IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "gif"]);

export type StorageBucketName =
  | typeof PRIVATE_ASSETS_BUCKET
  | typeof PUBLIC_IMAGES_BUCKET;

export interface ResolvedStorageLocation {
  bucket: StorageBucketName;
  path: string;
}

export interface FileValidationInput {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface AssetMetadata {
  fileName: string;
  fileSize: string;
  fileSizeBytes: number;
  fileType: string;
  contentType: string;
}

function assertSafePath(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (
    !normalized ||
    normalized.includes("..") ||
    normalized.includes("\0") ||
    normalized.startsWith("/")
  ) {
    throw new Error("Invalid storage path");
  }
  return normalized;
}

function slugifyFileName(fileName: string): { base: string; ext: string } {
  const lastDot = fileName.lastIndexOf(".");
  const rawBase = lastDot > 0 ? fileName.slice(0, lastDot) : fileName;
  const rawExt = lastDot > 0 ? fileName.slice(lastDot + 1).toLowerCase() : "";

  const safeBase = rawBase
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);

  const safeExt = rawExt.replace(/[^a-z0-9]/g, "");
  return {
    base: safeBase || "file",
    ext: safeExt,
  };
}

export function validateUploadFile(
  input: FileValidationInput,
  kind: "asset" | "image"
): { extension: string; contentType: string } {
  const { ext } = slugifyFileName(input.fileName);
  const mime = (input.mimeType || "").toLowerCase().split(";")[0].trim();

  if (input.sizeBytes <= 0) {
    throw new Error("File cannot be empty");
  }

  if (kind === "asset") {
    if (input.sizeBytes >= MAX_PRIVATE_ASSET_BYTES) {
      throw new Error("File must be smaller than 50 MB");
    }
    if (!ALLOWED_ASSET_EXTENSIONS.has(ext) || (mime && !ALLOWED_ASSET_MIME_TYPES.has(mime))) {
      throw new Error("Only .zip files are accepted");
    }
    return {
      extension: "zip",
      contentType: mime && mime !== "application/octet-stream" ? mime : "application/zip",
    };
  }

  if (input.sizeBytes > MAX_PUBLIC_IMAGE_BYTES) {
    throw new Error("Image must be 10 MB or smaller");
  }
  if (!ALLOWED_IMAGE_EXTENSIONS.has(ext) || !ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
    throw new Error("Unsupported image type. Allowed: JPG, PNG, WEBP, GIF");
  }
  return { extension: ext, contentType: mime };
}

/**
 * Verifies ZIP magic header (`PK\x03\x04`, `PK\x05\x06`, or `PK\x07\x08`)
 * to prevent renamed non-ZIP files from being stored in `product-assets`.
 */
export function assertValidZipBuffer(buffer: ArrayBuffer | Uint8Array): void {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new Error("Invalid ZIP archive");
  }
  const sig3 = bytes[2];
  const sig4 = bytes[3];
  const isZipSig =
    (sig3 === 0x03 && sig4 === 0x04) ||
    (sig3 === 0x05 && sig4 === 0x06) ||
    (sig3 === 0x07 && sig4 === 0x08);
  if (!isZipSig) {
    throw new Error("Invalid ZIP archive");
  }
}

/**
 * Generates a unique, seller-scoped storage path matching Storage RLS:
 * `<sellerId>/[<productId>/]<sanitized-name>-<uuid>.<ext>`
 */
export function buildUniqueStoragePath(
  sellerId: string,
  originalFileName: string,
  productId?: string
): string {
  const safeSellerId = assertSafePath(sellerId).split("/")[0];
  if (!safeSellerId) {
    throw new Error("Seller ID is required to construct storage path");
  }

  const { base, ext } = slugifyFileName(originalFileName);
  const suffix = randomUUID();
  const fileSegment = ext ? `${base}-${suffix}.${ext}` : `${base}-${suffix}`;

  if (productId) {
    const safeProductId = assertSafePath(productId).split("/")[0];
    if (safeProductId) {
      return `${safeSellerId}/${safeProductId}/${fileSegment}`;
    }
  }

  return `${safeSellerId}/${fileSegment}`;
}

/**
 * Resolves stored `asset_url` or public Supabase Storage URLs into bucket + object path.
 */
export function resolveStorageLocation(
  rawUrl: string,
  defaultBucket: StorageBucketName = PRIVATE_ASSETS_BUCKET
): ResolvedStorageLocation {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) {
    throw new Error("Storage reference is empty");
  }

  if (trimmed.startsWith(`storage://${PRIVATE_ASSETS_BUCKET}/`)) {
    const path = assertSafePath(
      trimmed.slice(`storage://${PRIVATE_ASSETS_BUCKET}/`.length)
    );
    return { bucket: PRIVATE_ASSETS_BUCKET, path };
  }

  if (trimmed.startsWith(`storage://${PUBLIC_IMAGES_BUCKET}/`)) {
    const path = assertSafePath(
      trimmed.slice(`storage://${PUBLIC_IMAGES_BUCKET}/`.length)
    );
    return { bucket: PUBLIC_IMAGES_BUCKET, path };
  }

  if (trimmed.startsWith(`${PRIVATE_ASSETS_BUCKET}/`)) {
    const path = assertSafePath(trimmed.slice(`${PRIVATE_ASSETS_BUCKET}/`.length));
    return { bucket: PRIVATE_ASSETS_BUCKET, path };
  }

  if (trimmed.startsWith(`${PUBLIC_IMAGES_BUCKET}/`)) {
    const path = assertSafePath(trimmed.slice(`${PUBLIC_IMAGES_BUCKET}/`.length));
    return { bucket: PUBLIC_IMAGES_BUCKET, path };
  }

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    const parsed = new URL(trimmed);
    const match = parsed.pathname.match(
      /\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/
    );
    if (!match) {
      throw new Error("Unsupported external asset URL");
    }
    const bucket = match[1];
    if (bucket !== PRIVATE_ASSETS_BUCKET && bucket !== PUBLIC_IMAGES_BUCKET) {
      throw new Error("Unsupported storage bucket");
    }
    return {
      bucket,
      path: assertSafePath(decodeURIComponent(match[2])),
    };
  }

  return {
    bucket: defaultBucket,
    path: assertSafePath(trimmed),
  };
}

export function formatStorageReference(
  bucket: StorageBucketName,
  path: string
): string {
  return `storage://${bucket}/${assertSafePath(path)}`;
}

export async function uploadStorageObject(
  client: SupabaseClient,
  params: {
    bucket: StorageBucketName;
    path: string;
    body: ArrayBuffer | Uint8Array | Blob | Buffer;
    contentType: string;
    upsert?: boolean;
  }
): Promise<{ path: string; reference: string; publicUrl: string | null }> {
  const safePath = assertSafePath(params.path);

  const { data, error } = await client.storage
    .from(params.bucket)
    .upload(safePath, params.body, {
      contentType: params.contentType,
      upsert: params.upsert ?? false,
    });

  if (error || !data) {
    throw new Error("Failed to upload file");
  }

  const publicUrl =
    params.bucket === PUBLIC_IMAGES_BUCKET
      ? getPublicStorageUrl(client, { bucket: params.bucket, path: data.path })
      : null;

  return {
    path: data.path,
    reference: formatStorageReference(params.bucket, data.path),
    publicUrl,
  };
}

export async function deleteStorageObject(
  client: SupabaseClient,
  params: { bucket: StorageBucketName; path: string }
): Promise<void> {
  const safePath = assertSafePath(params.path);
  const { error } = await client.storage.from(params.bucket).remove([safePath]);
  if (error) {
    throw new Error("Failed to delete storage object");
  }
}

export function getPublicStorageUrl(
  client: SupabaseClient,
  params: { bucket: typeof PUBLIC_IMAGES_BUCKET; path: string }
): string {
  const safePath = assertSafePath(params.path);
  const { data } = client.storage.from(params.bucket).getPublicUrl(safePath);
  return data.publicUrl;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function inferExtensionAndMime(
  path: string,
  metadataContentType?: string | null
): { ext: string; fileType: string; contentType: string } {
  const extMatch = path.toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : "zip";
  const extToMime: Record<string, { type: string; mime: string }> = {
    zip: { type: "ZIP", mime: "application/zip" },
    pdf: { type: "PDF", mime: "application/pdf" },
  };

  if (metadataContentType && metadataContentType !== "application/octet-stream") {
    const mapped = extToMime[ext];
    return {
      ext,
      fileType: mapped?.type ?? (metadataContentType.split("/")[1]?.toUpperCase() || "ZIP"),
      contentType: metadataContentType,
    };
  }

  const fallback = extToMime[ext] ?? {
    type: ext.toUpperCase() || "ZIP",
    mime: "application/zip",
  };
  return {
    ext,
    fileType: fallback.type,
    contentType: fallback.mime,
  };
}

function sanitizeDownloadTitle(title: string, ext: string): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  const base = cleaned || "download";
  return base.toLowerCase().endsWith(`.${ext}`) ? base : `${base}.${ext}`;
}

export async function getPrivateAssetMetadata(
  adminClient: SupabaseClient,
  assetUrl: string,
  productTitle: string
): Promise<AssetMetadata> {
  const location = resolveStorageLocation(assetUrl, PRIVATE_ASSETS_BUCKET);
  const { data, error } = await adminClient.storage
    .from(location.bucket)
    .info(location.path);

  if (error || !data) {
    throw Object.assign(new Error("File is currently unavailable"), {
      status: 404,
    });
  }

  const fileSizeBytes = Number(data.size ?? 0);
  const { ext, fileType, contentType } = inferExtensionAndMime(
    location.path,
    data.contentType
  );

  return {
    fileName: sanitizeDownloadTitle(productTitle, ext),
    fileSize: formatFileSize(fileSizeBytes),
    fileSizeBytes,
    fileType,
    contentType,
  };
}

export async function createPrivateSignedDownloadUrl(
  adminClient: SupabaseClient,
  params: {
    assetUrl: string;
    productTitle: string;
    expiresInSeconds?: number;
  }
): Promise<{ downloadUrl: string; fileName: string }> {
  const location = resolveStorageLocation(params.assetUrl, PRIVATE_ASSETS_BUCKET);
  const expiresInSeconds = params.expiresInSeconds ?? 3600;

  const { data: existsData, error: existsError } = await adminClient.storage
    .from(location.bucket)
    .exists(location.path);

  if (existsError || !existsData) {
    throw Object.assign(new Error("File is currently unavailable"), {
      status: 404,
    });
  }

  const { ext } = inferExtensionAndMime(location.path);
  const fileName = sanitizeDownloadTitle(params.productTitle, ext);

  const { data, error } = await adminClient.storage
    .from(location.bucket)
    .createSignedUrl(location.path, expiresInSeconds, {
      download: fileName,
    });

  if (error || !data?.signedUrl) {
    throw new Error("Unable to prepare download link");
  }

  return {
    downloadUrl: data.signedUrl,
    fileName,
  };
}
