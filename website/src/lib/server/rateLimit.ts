import { NextRequest } from "next/server";
import { jsonWithCors } from "@/lib/server/http";

interface WindowEntry {
  timestamps: number[];
}

const stores = new Map<string, Map<string, WindowEntry>>();
let lastCleanupAt = 0;

function cleanupExpired(now: number, maxAgeMs: number) {
  if (now - lastCleanupAt < 60_000) return;
  lastCleanupAt = now;
  for (const [, bucket] of stores) {
    for (const [key, entry] of bucket) {
      if (
        entry.timestamps.length === 0 ||
        entry.timestamps[entry.timestamps.length - 1] < now - maxAgeMs
      ) {
        bucket.delete(key);
      }
    }
  }
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for") || "";
  const firstForwarded = forwarded.split(",")[0]?.trim();
  if (firstForwarded) return firstForwarded;
  const realIp = (req.headers.get("x-real-ip") || "").trim();
  if (realIp) return realIp;
  const cfIp = (req.headers.get("cf-connecting-ip") || "").trim();
  if (cfIp) return cfIp;
  return "unknown";
}

export interface RateLimitResult {
  ok: boolean;
  limit: number;
  remaining: number;
  retryAfterSec: number;
}

/**
 * In-memory sliding-window limiter scoped by bucket name + caller key (e.g. client IP).
 * Note: per-instance on serverless runtimes, providing first-line abuse protection without
 * blocking legitimate retries.
 */
export function checkRateLimit(opts: {
  bucket: string;
  key: string;
  limit: number;
  windowMs: number;
  now?: number;
}): RateLimitResult {
  const now = opts.now ?? Date.now();
  const windowStart = now - opts.windowMs;
  cleanupExpired(now, Math.max(opts.windowMs, 10 * 60_000));

  let bucketMap = stores.get(opts.bucket);
  if (!bucketMap) {
    bucketMap = new Map<string, WindowEntry>();
    stores.set(opts.bucket, bucketMap);
  }

  const prev = bucketMap.get(opts.key)?.timestamps ?? [];
  const active = prev.filter((ts) => ts > windowStart);

  if (active.length >= opts.limit) {
    const oldestActive = active[0] ?? now;
    const retryAfterMs = Math.max(1000, oldestActive + opts.windowMs - now);
    bucketMap.set(opts.key, { timestamps: active });
    return {
      ok: false,
      limit: opts.limit,
      remaining: 0,
      retryAfterSec: Math.ceil(retryAfterMs / 1000),
    };
  }

  active.push(now);
  bucketMap.set(opts.key, { timestamps: active });
  return {
    ok: true,
    limit: opts.limit,
    remaining: Math.max(0, opts.limit - active.length),
    retryAfterSec: 0,
  };
}

export function enforceRateLimit(
  req: NextRequest,
  opts: { bucket: string; limit: number; windowMs: number; suffix?: string },
) {
  const ip = getClientIp(req);
  const key = opts.suffix ? `${ip}:${opts.suffix}` : ip;
  const result = checkRateLimit({
    bucket: opts.bucket,
    key,
    limit: opts.limit,
    windowMs: opts.windowMs,
  });

  if (!result.ok) {
    const res = jsonWithCors(
      req,
      {
        error: "Too many requests. Please slow down and try again shortly.",
        code: "RATE_LIMITED",
        retryAfterSeconds: result.retryAfterSec,
      },
      { status: 429 },
    );
    res.headers.set("Retry-After", String(result.retryAfterSec));
    return res;
  }

  return null;
}

export function resetRateLimitBuckets() {
  stores.clear();
  lastCleanupAt = 0;
}
