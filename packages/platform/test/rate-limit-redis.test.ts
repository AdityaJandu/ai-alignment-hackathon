import { beforeEach, describe, expect, it, vi } from "vitest";

const upstashLimit = vi.hoisted(() => vi.fn());

vi.mock("../src/redis", () => ({ isRedisConfigured: true, redis: {} }));

vi.mock("@upstash/ratelimit", () => {
  return {
    Ratelimit: class MockRatelimit {
      prefix: string;
      constructor(opts: { prefix: string }) {
        this.prefix = opts.prefix;
      }
      limit = upstashLimit;
      static slidingWindow = vi.fn((count: number, window: string) => ({ count, window }));
      static fixedWindow = vi.fn((count: number, window: string) => ({ count, window }));
    },
  };
});

import { createRateLimiter } from "../src/rate-limit";

describe("createRateLimiter with Redis configured", () => {
  beforeEach(() => {
    upstashLimit.mockReset();
  });

  it("delegates the decision to the Upstash sliding window limiter", async () => {
    // Upstash reports `reset` as an epoch-ms timestamp, not a delta.
    const resetAt = Date.now() + 4200;
    upstashLimit.mockResolvedValue({ success: true, remaining: 29, reset: resetAt });
    const limiter = createRateLimiter({ prefix: "rl:test", max: 30, windowSeconds: 60 });

    const decision = await limiter.limit("usr_1");

    expect(upstashLimit).toHaveBeenCalledWith("usr_1");
    expect(decision.success).toBe(true);
    expect(decision.remaining).toBe(29);
    // Consumers format resetMs as delta-seconds for retry-after; a raw epoch would print ~1.7e9.
    expect(decision.resetMs).toBeGreaterThan(3900);
    expect(decision.resetMs).toBeLessThanOrEqual(4200);
  });

  it("clamps an already-past Upstash reset to zero instead of a negative retry-after", async () => {
    upstashLimit.mockResolvedValue({ success: false, remaining: 0, reset: Date.now() - 500 });
    const limiter = createRateLimiter({ prefix: "rl:test", max: 30, windowSeconds: 60 });

    const decision = await limiter.limit("usr_1");

    expect(decision.resetMs).toBe(0);
  });

  it("fails open when Upstash errors so a Redis blip cannot lock every caller out", async () => {
    upstashLimit.mockRejectedValue(new Error("Upstash timeout"));
    const limiter = createRateLimiter({ prefix: "rl:test", max: 30, windowSeconds: 60 });

    expect(await limiter.limit("usr_1")).toEqual({ success: true, remaining: 0, resetMs: 0 });
  });
});
