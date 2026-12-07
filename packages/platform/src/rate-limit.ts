import { Ratelimit } from "@upstash/ratelimit";
import { logger } from "./cache";
import { isRedisConfigured, redis } from "./redis";

export interface RateLimitDecision {
  success: boolean;
  remaining: number;
  resetMs: number;
}

export interface RateLimiter {
  readonly prefix: string;
  limit(identifier: string): Promise<RateLimitDecision>;
}

/** Keys retained by the in-memory fallback before the oldest are evicted. */
const DEFAULT_MAX_KEYS = 5_000;

/**
 * Per-process sliding window used only when Upstash credentials are absent, so local dev and
 * Vitest stay fast and memory-safe.
 * shortcut: counters live in one process, so shared enforcement requires configured Redis.
 */
class BoundedWindow {
  private readonly hits = new Map<string, number[]>();

  constructor(private readonly maxKeys: number) {}

  take(identifier: string, max: number, windowMs: number): RateLimitDecision {
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (this.hits.get(identifier) ?? []).filter((hit) => hit > cutoff);

    if (timestamps.length >= max) {
      this.hits.set(identifier, timestamps);
      const oldest = timestamps[0] ?? now;
      return { success: false, remaining: 0, resetMs: oldest + windowMs - now };
    }

    timestamps.push(now);
    this.hits.set(identifier, timestamps);
    if (this.hits.size > this.maxKeys) {
      const oldest = this.hits.keys().next().value;
      if (oldest !== undefined) this.hits.delete(oldest);
    }

    return { success: true, remaining: max - timestamps.length, resetMs: windowMs };
  }
}

/**
 * Creates a rate limiter backed by Upstash Redis when configured, falling back to a bounded
 * in-memory window otherwise. Redis failures fail open: a transient Upstash blip must not
 * lock every caller out of the API gateway.
 */
export function createRateLimiter(opts: {
  prefix: string;
  max: number;
  windowSeconds: number;
  maxKeys?: number;
}): RateLimiter {
  const windowMs = opts.windowSeconds * 1000;
  const fallback = new BoundedWindow(opts.maxKeys ?? DEFAULT_MAX_KEYS);

  const upstash = isRedisConfigured
    ? new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(opts.max, `${opts.windowSeconds} s`),
        analytics: true,
        prefix: opts.prefix,
      })
    : null;

  return {
    prefix: opts.prefix,
    async limit(identifier: string): Promise<RateLimitDecision> {
      if (!upstash) return fallback.take(identifier, opts.max, windowMs);

      try {
        const { success, remaining, reset } = await upstash.limit(identifier);
        // Upstash reports `reset` as an epoch-ms timestamp; every consumer formats resetMs as a
        // delta (retry-after seconds), so convert here once instead of printing ~1.7e9.
        return { success, remaining, resetMs: Math.max(0, reset - Date.now()) };
      } catch (err) {
        logger.warn({ namespace: "rate-limit", keyPrefix: opts.prefix, err }, "Redis limit error");
        return { success: true, remaining: 0, resetMs: 0 };
      }
    },
  };
}

/**
 * Auth endpoints — IP-based, used in edge middleware / auth proxy
 * 10 requests per 60 seconds
 */
export const authRateLimit = createRateLimiter({
  prefix: "rl:auth",
  max: 10,
  windowSeconds: 60,
});

/**
 * General tRPC procedures — user-based
 * 30 requests per 60 seconds
 */
export const generalRateLimit = createRateLimiter({
  prefix: "rl:trpc",
  max: 30,
  windowSeconds: 60,
});

/**
 * Organization / tenant procedures — org-based
 * 120 requests per 60 seconds
 */
export const orgRateLimit = createRateLimiter({
  prefix: "rl:org",
  max: 120,
  windowSeconds: 60,
});

/**
 * AI & Signal Generation — compute-intensive, user-based
 * 10 generations per 60 seconds
 */
export const aiGenerationRateLimit = createRateLimiter({
  prefix: "rl:ai",
  max: 10,
  windowSeconds: 60,
});

/**
 * Inbound provider webhooks — IP and provider based. Nango bursts during initial backfill,
 * so the ceiling is generous enough that legitimate syncs are never dropped.
 */
export const webhookRateLimit = createRateLimiter({
  prefix: "rl:webhook",
  max: 300,
  windowSeconds: 60,
});
