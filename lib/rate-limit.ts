import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import type { NextRequest } from "next/server";

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
};

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_MINUTE = 60;

type Bucket = {
  tokens: number;
  lastRefillMs: number;
};

const globalBuckets = globalThis as unknown as {
  __rateLimitBuckets?: Map<string, Bucket>;
  __upstashRatelimit?: Ratelimit | null;
};

function getBuckets(): Map<string, Bucket> {
  if (!globalBuckets.__rateLimitBuckets) {
    globalBuckets.__rateLimitBuckets = new Map<string, Bucket>();
  }
  return globalBuckets.__rateLimitBuckets;
}

function getUpstashLimiter(): Ratelimit | null {
  if (globalBuckets.__upstashRatelimit !== undefined) {
    return globalBuckets.__upstashRatelimit;
  }
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) {
    const redis = new Redis({ url, token });
    globalBuckets.__upstashRatelimit = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(MAX_REQUESTS_PER_MINUTE, "60 s"),
      analytics: false,
      prefix: "josaa_finder_rl",
    });
  } else {
    globalBuckets.__upstashRatelimit = null;
  }
  return globalBuckets.__upstashRatelimit;
}

export function extractClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}

export function checkInMemoryRateLimit(
  identifier: string,
  nowMs: number = Date.now(),
  limit: number = MAX_REQUESTS_PER_MINUTE,
  windowMs: number = WINDOW_MS
): RateLimitResult {
  const buckets = getBuckets();
  const existing = buckets.get(identifier);
  const refillRatePerMs = limit / windowMs;

  if (!existing) {
    buckets.set(identifier, {
      tokens: limit - 1,
      lastRefillMs: nowMs,
    });
    return {
      allowed: true,
      limit,
      remaining: limit - 1,
      resetAtMs: nowMs + windowMs,
    };
  }

  const elapsed = Math.max(0, nowMs - existing.lastRefillMs);
  const refilled = Math.min(limit, existing.tokens + elapsed * refillRatePerMs);

  if (refilled < 1) {
    const msUntilOne = Math.ceil((1 - refilled) / refillRatePerMs);
    existing.tokens = refilled;
    existing.lastRefillMs = nowMs;
    return {
      allowed: false,
      limit,
      remaining: 0,
      resetAtMs: nowMs + msUntilOne,
    };
  }

  const nextTokens = refilled - 1;
  existing.tokens = nextTokens;
  existing.lastRefillMs = nowMs;

  // Periodic cleanup if map grows large
  if (buckets.size > 10_000) {
    for (const [k, b] of buckets.entries()) {
      if (nowMs - b.lastRefillMs > windowMs * 2) {
        buckets.delete(k);
      }
    }
  }

  return {
    allowed: true,
    limit,
    remaining: Math.floor(nextTokens),
    resetAtMs: nowMs + windowMs,
  };
}

export function resetInMemoryRateLimiter(): void {
  getBuckets().clear();
}

export async function rateLimitRequest(req: NextRequest): Promise<RateLimitResult> {
  const ip = extractClientIp(req);
  const upstash = getUpstashLimiter();
  if (upstash) {
    try {
      const res = await upstash.limit(ip);
      return {
        allowed: res.success,
        limit: res.limit,
        remaining: res.remaining,
        resetAtMs: res.reset,
      };
    } catch {
      // Fall back to in-memory limiter if Upstash is temporarily unreachable
      return checkInMemoryRateLimit(ip);
    }
  }
  return checkInMemoryRateLimit(ip);
}
