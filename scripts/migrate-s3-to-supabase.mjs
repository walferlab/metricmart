#!/usr/bin/env node
/**
 * Idempotent AWS S3 -> Supabase Storage migration script for `public.products.asset_url`.
 *
 * Uses Node's built-in `crypto` (AWS Signature V4) + `fetch` so no @aws-sdk packages are needed.
 * Preserves seller ownership (`<seller_id>/<filename>` inside private bucket `product-assets`).
 * Updates `public.products.asset_url` ONLY after verifying upload + signed download access.
 * Never deletes S3 objects.
 *
 * Usage:
 *   node scripts/migrate-s3-to-supabase.mjs --dry-run
 *   node scripts/migrate-s3-to-supabase.mjs
 *   node scripts/migrate-s3-to-supabase.mjs --retry-failed
 *
 * Required env vars:
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SECRET_KEY (or NEXT_SUPABASE_SERVICE_ROLE_KEY)
 *   AWS_S3_REGION
 *   AWS_S3_BUCKET_NAME
 *   AWS_S3_ACCESS_KEY_ID
 *   AWS_S3_SECRET_ACCESS_KEY
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const PRIVATE_ASSETS_BUCKET = "product-assets";
const STATE_FILE = path.resolve("scripts/.s3-migration-state.json");

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile(path.resolve(".env.local"));
loadEnvFile(path.resolve(".env"));

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has("--dry-run");
const RETRY_FAILED = args.has("--retry-failed");

function requireEnv(name) {
  const val = process.env[name];
  if (!val) throw new Error(`Missing required environment variable: ${name}`);
  return val;
}

function sha256Hex(data) {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function hmac(key, data) {
  return crypto.createHmac("sha256", key).update(data).digest();
}

function encodeS3Key(key) {
  return key
    .split("/")
    .map((segment) => encodeURIComponent(segment).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`))
    .join("/");
}

function extractS3Key(assetUrl, bucket) {
  if (assetUrl.startsWith("s3://")) {
    return assetUrl.replace(/^s3:\/\/[^/]+\//, "");
  }
  if (assetUrl.startsWith("http://") || assetUrl.startsWith("https://")) {
    const pathname = new URL(assetUrl).pathname.replace(/^\//, "");
    const prefix = `${bucket}/`;
    return pathname.startsWith(prefix) ? pathname.slice(prefix.length) : pathname;
  }
  return assetUrl.replace(/^\/+/, "");
}

function deriveTargetPath(product) {
  const assetUrl = product.asset_url;
  const legacyMatch = assetUrl.match(/^products\/([^/]+)\/asset\/(.+)$/);
  if (legacyMatch) {
    return `${legacyMatch[1]}/${legacyMatch[2]}`;
  }
  const fileName = assetUrl.split("/").pop() || `${product.id}.pdf`;
  return `${product.seller_id}/${fileName}`;
}

async function fetchFromS3({ region, bucket, accessKeyId, secretAccessKey, key }) {
  const host = `${bucket}.s3.${region}.amazonaws.com`;
  const canonicalUri = `/${encodeS3Key(key)}`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex("");

  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    "GET",
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, "s3");
  const kSigning = hmac(kService, "aws4_request");
  const signature = crypto
    .createHmac("sha256", kSigning)
    .update(stringToSign)
    .digest("hex");

  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(`https://${host}${canonicalUri}`, {
    method: "GET",
    headers: {
      Host: host,
      "x-amz-date": amzDate,
      "x-amz-content-sha256": payloadHash,
      Authorization: authorization,
    },
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`S3 GET failed (${res.status}) for ${key}: ${errBody.slice(0, 300)}`);
  }

  const contentType = res.headers.get("content-type") || "application/pdf";
  const buffer = Buffer.from(await res.arrayBuffer());
  return { buffer, contentType };
}

function loadState() {
  if (!fs.existsSync(STATE_FILE)) return { migrated: {}, failed: {} };
  return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
}

function saveState(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

async function main() {
  const supabaseUrl = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
  const secretKey =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.NEXT_SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secretKey) {
    throw new Error(
      "Missing required environment variable: SUPABASE_SECRET_KEY (or NEXT_SUPABASE_SERVICE_ROLE_KEY)"
    );
  }
  const region = requireEnv("AWS_S3_REGION");
  const s3Bucket = requireEnv("AWS_S3_BUCKET_NAME");
  const accessKeyId = requireEnv("AWS_S3_ACCESS_KEY_ID");
  const secretAccessKey = requireEnv("AWS_S3_SECRET_ACCESS_KEY");

  const supabase = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const { data: products, error } = await supabase
    .from("products")
    .select("id, seller_id, title, asset_url")
    .order("created_at", { ascending: true });

  if (error) throw new Error(`Failed to fetch products: ${error.message}`);

  const state = loadState();
  const candidates = (products || []).filter((p) => {
    if (!p.asset_url) return false;
    if (p.asset_url.startsWith(`storage://${PRIVATE_ASSETS_BUCKET}/`)) return false;
    if (RETRY_FAILED) return Boolean(state.failed[p.id]);
    return true;
  });

  console.log(`Found ${candidates.length} product asset(s) pending migration.`);

  for (const product of candidates) {
    const s3Key = extractS3Key(product.asset_url, s3Bucket);
    const targetPath = deriveTargetPath(product);
    const newReference = `storage://${PRIVATE_ASSETS_BUCKET}/${targetPath}`;

    try {
      if (DRY_RUN) {
        console.log(`[DRY-RUN] ${product.id}: ${s3Key} -> ${newReference}`);
        continue;
      }

      // Idempotency check: skip upload if object already exists in Supabase Storage
      const { data: alreadyExists } = await supabase.storage
        .from(PRIVATE_ASSETS_BUCKET)
        .exists(targetPath);

      let expectedSize = null;
      if (!alreadyExists) {
        const { buffer, contentType } = await fetchFromS3({
          region,
          bucket: s3Bucket,
          accessKeyId,
          secretAccessKey,
          key: s3Key,
        });
        expectedSize = buffer.length;

        const { error: uploadError } = await supabase.storage
          .from(PRIVATE_ASSETS_BUCKET)
          .upload(targetPath, buffer, {
            contentType,
            upsert: false,
          });

        if (uploadError) {
          throw new Error(`Supabase upload failed: ${uploadError.message}`);
        }
      }

      // Verify uploaded object metadata & signed URL accessibility before updating DB
      const { data: infoData, error: infoError } = await supabase.storage
        .from(PRIVATE_ASSETS_BUCKET)
        .info(targetPath);

      if (infoError || !infoData) {
        throw new Error(`Verification info() failed: ${infoError?.message || "missing"}`);
      }

      if (expectedSize !== null && Number(infoData.size) !== expectedSize) {
        throw new Error(
          `Size mismatch after upload: expected ${expectedSize}, got ${infoData.size}`
        );
      }

      const { data: signedData, error: signError } = await supabase.storage
        .from(PRIVATE_ASSETS_BUCKET)
        .createSignedUrl(targetPath, 120);

      if (signError || !signedData?.signedUrl) {
        throw new Error(`Signed URL verification failed: ${signError?.message}`);
      }

      const verifyRes = await fetch(signedData.signedUrl, { method: "HEAD" });
      if (!verifyRes.ok) {
        throw new Error(`Signed URL HEAD check returned ${verifyRes.status}`);
      }

      const { error: updateError } = await supabase
        .from("products")
        .update({ asset_url: newReference })
        .eq("id", product.id);

      if (updateError) {
        throw new Error(`DB update failed: ${updateError.message}`);
      }

      delete state.failed[product.id];
      state.migrated[product.id] = {
        from: product.asset_url,
        to: newReference,
        size: infoData.size,
        migratedAt: new Date().toISOString(),
      };
      saveState(state);
      console.log(`[MIGRATED] ${product.id} -> ${newReference}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      state.failed[product.id] = {
        assetUrl: product.asset_url,
        targetPath,
        error: msg,
        failedAt: new Date().toISOString(),
      };
      saveState(state);
      console.error(`[FAILED] ${product.id}: ${msg}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
