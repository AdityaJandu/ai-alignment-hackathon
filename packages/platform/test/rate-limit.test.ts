import { describe, expect, it, vi } from "vitest";

vi.mock("../src/redis", () => ({ isRedisConfigured: false, redis: {} }));

vi.mock("@upstash/ratelimit", () => {
  return {
    Ratelimit: class MockRatelimit {
      prefix: string;
      constructor(opts: { prefix: string }) {
        this.prefix = opts.prefix;
      }
      limit = vi.fn();
      static slidingWindow = vi.fn((count: number, window: string) => ({ count, window }));
      static fixedWindow = vi.fn((count: number, window: string) => ({ count, window }));
    },
  };
});

import { createRateLimiter } from "../src/rate-limit";

describe("createRateLimiter in-memory fallback", () => {
  it("blocks the request that crosses the ceiling when Redis is unconfigured", async () => {
    const limiter = createRateLimiter({ prefix: "rl:test", max: 2, windowSeconds: 60 });

    expect((await limiter.limit("usr_1")).success).toBe(true);
    expect((await limiter.limit("usr_1")).success).toBe(true);
    expect((await limiter.limit("usr_1")).success).toBe(false);
  });

  it("tracks each identifier independently", async () => {
    const limiter = createRateLimiter({ prefix: "rl:test", max: 1, windowSeconds: 60 });

    expect((await limiter.limit("usr_1")).success).toBe(true);
    expect((await limiter.limit("usr_2")).success).toBe(true);
  });

  it("evicts the oldest identifiers once the key cap is reached so the map stays bounded", async () => {
    const limiter = createRateLimiter({
      prefix: "rl:test",
      max: 1,
      windowSeconds: 60,
      maxKeys: 5,
    });

    for (let index = 0; index < 50; index += 1) {
      await limiter.limit(`id_${index}`);
    }

    // id_0 was evicted, so its counter restarts instead of staying permanently blocked.
    expect((await limiter.limit("id_0")).success).toBe(true);
  });
});
