import { createHash } from "crypto";

if (typeof window !== "undefined") {
  throw new Error("Request security utilities must only run on the server");
}

interface RateBucket {
  timestamps: number[];
}

const MAX_TRACKED_KEYS = 5000;
const rateBuckets = new Map<string, RateBucket>();

function extractClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

function sha256WithSalt(value: string): string {
  const salt =
    process.env.RATE_LIMIT_SALT ||
    process.env.SUPABASE_SECRET_KEY?.slice(0, 16) ||
    "metricmart-request-guard";
  return createHash("sha256").update(`${salt}:${value}`).digest("hex");
}

export function getClientIpHash(req: Request): string {
  return sha256WithSalt(extractClientIp(req));
}

export function getUserAgentHash(req: Request): string | null {
  const ua = req.headers.get("user-agent")?.trim();
  if (!ua) return null;
  return sha256WithSalt(ua.slice(0, 256));
}

function getAllowedHosts(req: Request): Set<string> {
  const hosts = new Set<string>();
  const reqHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (reqHost) {
    hosts.add(reqHost.split(",")[0].trim().toLowerCase());
  }

  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      const cfgHost = new URL(configured).host.toLowerCase();
      hosts.add(cfgHost);
      if (cfgHost.startsWith("www.")) {
        hosts.add(cfgHost.slice(4));
      } else {
        hosts.add(`www.${cfgHost}`);
      }
    } catch {
      // Ignore malformed env value
    }
  }

  hosts.add("metricmart.in");
  hosts.add("www.metricmart.in");
  return hosts;
}

/**
 * Blocks cross-site browser POST requests (CSRF protection for unauthenticated
 * endpoints such as free downloads and review submissions).
 */
export function isSameOriginRequest(req: Request): boolean {
  const fetchSite = req.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "same-site" && fetchSite !== "none") {
    return false;
  }

  const origin = req.headers.get("origin")?.trim();
  if (!origin) {
    return true;
  }

  try {
    const originHost = new URL(origin).host.toLowerCase();
    const allowed = getAllowedHosts(req);
    if (allowed.has(originHost)) return true;

    if (
      process.env.NODE_ENV !== "production" &&
      (originHost.startsWith("localhost:") ||
        originHost === "localhost" ||
        originHost.startsWith("127.0.0.1:"))
    ) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Bounded in-memory sliding-window rate limiter.
 * Protects single serverless instances immediately; pair with Upstash Redis for
 * strict multi-region global limits at scale.
 */
export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;

  if (rateBuckets.size >= MAX_TRACKED_KEYS) {
    for (const [bucketKey, bucket] of rateBuckets) {
      if (
        bucket.timestamps.length === 0 ||
        bucket.timestamps[bucket.timestamps.length - 1] < cutoff
      ) {
        rateBuckets.delete(bucketKey);
      }
    }
    if (rateBuckets.size >= MAX_TRACKED_KEYS) {
      const oldestKey = rateBuckets.keys().next().value;
      if (oldestKey) rateBuckets.delete(oldestKey);
    }
  }

  const existing = rateBuckets.get(key);
  const recent = (existing?.timestamps ?? []).filter((ts) => ts > cutoff);

  if (recent.length >= maxRequests) {
    const oldestInWindow = recent[0] ?? now;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldestInWindow + windowMs - now) / 1000)
    );
    rateBuckets.set(key, { timestamps: recent });
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  rateBuckets.set(key, { timestamps: recent });
  return { allowed: true, retryAfterSec: 0 };
}

export function sanitizePlainText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  // Strip ASCII control characters except standard newlines in comments
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maxLength);
}
