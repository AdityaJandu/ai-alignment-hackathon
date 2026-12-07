import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

// Mock the underlying redis client BEFORE importing the module under test. The hand-written mock
// has loose signatures (every command resolves `unknown`) so test payloads never need a cast to
// satisfy Upstash's overloaded real signatures.
const redisMock = vi.hoisted(() => ({
  get: vi.fn<(...args: [key: string]) => Promise<unknown>>(),
  mget: vi.fn<(...args: string[]) => Promise<unknown[]>>(),
  set: vi.fn<(...args: [key: string, value: unknown, options?: unknown]) => Promise<unknown>>(),
  del: vi.fn<(...args: string[]) => Promise<unknown>>(),
  scan: vi.fn<(...args: [cursor: number, options?: unknown]) => Promise<unknown>>(),
  incr: vi.fn<(...args: [key: string]) => Promise<unknown>>(),
}));

vi.mock("../src/redis", () => ({ isRedisConfigured: true, redis: redisMock }));

import {
  bumpTenantCacheVersion,
  cacheSpecFor,
  getCachedData,
  getCachedSWRData,
  getTenantCacheVersion,
  getWithSWR,
  invalidateCacheGroup,
  logger,
  primeSWRData,
  setCachedData,
} from "../src/cache";

const mockedRedis = redisMock;

/**
 * Reads one property off a value the cache layer hands back as `unknown`.
 * Throws so a shape change fails the test instead of silently reading `undefined`.
 */
function readField(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) {
    throw new Error(`Expected an object to read "${key}" from, received ${String(value)}`);
  }
  return Reflect.get(value, key);
}

/**
 * These specs test envelopes, versions and failure paths, not family shapes, so this validator
 * accepts any payload. Production families declare their own; see packages/core.
 */
function anySpec<T>() {
  return cacheSpecFor<T>("testFamily", 1, z.unknown());
}

/** getWithSWR with the spec argument filled in, so the tests below stay about timing and versions. */
async function swr<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: { staleTimeSeconds?: number; ttlSeconds?: number; tenantId?: string } = {},
): Promise<T> {
  return getWithSWR(key, fetcher, { ...options, cache: anySpec<T>() });
}

/** An entry as this version of the cache layer writes it: envelope fields around the payload. */
function envelope(data: unknown, fetchedAt: number): Record<string, unknown> {
  return { s: 1, tv: null, data, fetchedAt };
}

describe("getCachedData", () => {
  beforeEach(() => {
    // Reset, not clear: a queued mockResolvedValueOnce from one test must not be spent by the next.
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(logger, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns null when redis returns null on a cache miss", async () => {
    mockedRedis.get.mockResolvedValueOnce(null);
    const result = await getCachedData("test:key", anySpec());
    expect(result).toBeNull();
  });

  it("returns null when redis returns undefined on a cache miss", async () => {
    mockedRedis.get.mockResolvedValueOnce(undefined);
    const result = await getCachedData("test:key", anySpec());
    expect(result).toBeNull();
  });

  it("returns the payload stored inside the envelope", async () => {
    mockedRedis.get.mockResolvedValueOnce(envelope({ title: "board" }, Date.now()));

    expect(await getCachedData<{ title: string }>("test:key", anySpec())).toEqual({
      title: "board",
    });
  });

  it("keeps an ISO-looking string a string, because types are tagged and not guessed", async () => {
    const iso = "2026-08-27T02:00:00.000Z";
    mockedRedis.get.mockResolvedValueOnce(envelope({ providerStartedAt: iso }, Date.now()));

    const result = await getCachedData<{ providerStartedAt: Date | string }>("test:key", anySpec());
    expect(result?.providerStartedAt).toBe(iso);
  });

  it("rejects an entry written without an envelope and reports it", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
    mockedRedis.get.mockResolvedValueOnce({ createdAt: "2026-08-27T02:00:00.000Z" });

    expect(await getCachedData("legacy:key", anySpec())).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: "cache.decode_reject", reason: "envelope" }),
      expect.any(String),
    );
    warn.mockRestore();
  });

  it("returns null and logs error with parsed namespace when redis.get rejects with an Error", async () => {
    mockedRedis.get.mockRejectedValueOnce(new Error("Redis down"));
    const result = await getCachedData("curriculum:graph:123", anySpec());

    expect(result).toBeNull();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ namespace: "curriculum", keyPrefix: "curriculum:graph:123" }),
      "Redis Cache GET Error",
    );
  });

  it("returns null and logs without crashing when redis.get rejects with a non-Error value", async () => {
    mockedRedis.get.mockRejectedValueOnce("Network timeout failure");
    const result = await getCachedData("unknown_key", anySpec());

    expect(result).toBeNull();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        namespace: "unknown_key",
        keyPrefix: "unknown_key",
        err: "Network timeout failure",
      }),
      "Redis Cache GET Error",
    );
  });
});

describe("setCachedData", () => {
  beforeEach(() => {
    // Reset, not clear: a queued mockResolvedValueOnce from one test must not be spent by the next.
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(logger, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls redis with the provided custom TTL inside the envelope", async () => {
    mockedRedis.set.mockResolvedValueOnce("OK");
    await setCachedData("test:key", { foo: "bar" }, anySpec(), 120);

    expect(mockedRedis.set).toHaveBeenCalledWith(
      "test:key",
      expect.objectContaining({ s: 1, tv: null, data: { foo: "bar" } }),
      { ex: 120 },
    );
  });

  it("defaults to 86400 seconds TTL when ttlSeconds argument is omitted", async () => {
    mockedRedis.set.mockResolvedValueOnce("OK");
    await setCachedData("test:key", { foo: "bar" }, anySpec());

    expect(mockedRedis.set).toHaveBeenCalledWith(
      "test:key",
      expect.objectContaining({ s: 1, tv: null, data: { foo: "bar" } }),
      { ex: 86400 },
    );
  });

  it("swallows redis.set Error and logs error with namespace without throwing", async () => {
    mockedRedis.set.mockRejectedValueOnce(new Error("Redis down"));
    await expect(setCachedData("node:details", { foo: "bar" }, anySpec())).resolves.toBeUndefined();

    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ namespace: "node", keyPrefix: "node:details" }),
      "Redis Cache SET Error",
    );
  });

  it("swallows redis.set non-Error thrown value without crashing", async () => {
    mockedRedis.set.mockRejectedValueOnce("Non-Error redis set rejection");
    await expect(setCachedData("node:details", { foo: "bar" }, anySpec())).resolves.toBeUndefined();

    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        namespace: "node",
        keyPrefix: "node:details",
        err: "Non-Error redis set rejection",
      }),
      "Redis Cache SET Error",
    );
  });
});

describe("invalidateCacheGroup", () => {
  beforeEach(() => {
    // Reset, not clear: a queued mockResolvedValueOnce from one test must not be spent by the next.
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(logger, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("deletes exact 64-char hex hash keys directly via DEL without scanning", async () => {
    mockedRedis.del.mockResolvedValueOnce(1);
    const key = `auth:session:v2:${"a".repeat(64)}`;
    await invalidateCacheGroup(key);

    expect(mockedRedis.del).toHaveBeenCalledWith(key);
    expect(mockedRedis.scan).not.toHaveBeenCalled();
  });

  it("scans across 3+ pages in one call and deletes all accumulated matching keys", async () => {
    mockedRedis.scan
      .mockResolvedValueOnce([10, ["prefix:page1_a", "prefix:page1_b"]])
      .mockResolvedValueOnce([20, ["prefix:page2_a", "prefix:page2_b"]])
      .mockResolvedValueOnce([0, ["prefix:page3_a"]]);
    mockedRedis.del.mockResolvedValueOnce(5);

    await invalidateCacheGroup("prefix");

    expect(mockedRedis.scan).toHaveBeenCalledTimes(3);
    expect(mockedRedis.del).toHaveBeenCalledWith(
      "prefix:page1_a",
      "prefix:page1_b",
      "prefix:page2_a",
      "prefix:page2_b",
      "prefix:page3_a",
    );
  });

  it("parses string-formatted cursors returned by Redis correctly", async () => {
    mockedRedis.scan
      .mockResolvedValueOnce(["1", ["prefix:a"]])
      .mockResolvedValueOnce(["0", ["prefix:b"]]);
    mockedRedis.del.mockResolvedValueOnce(2);

    await invalidateCacheGroup("prefix");

    expect(mockedRedis.scan).toHaveBeenCalledTimes(2);
    expect(mockedRedis.del).toHaveBeenCalledWith("prefix:a", "prefix:b");
  });

  it("does not call redis.del when no keys match across scan iterations", async () => {
    mockedRedis.scan.mockResolvedValueOnce([0, []]);
    await invalidateCacheGroup("prefix");

    expect(mockedRedis.del).not.toHaveBeenCalled();
  });

  it("swallows redis.scan Error without throwing", async () => {
    mockedRedis.scan.mockRejectedValueOnce(new Error("Redis down"));
    await expect(invalidateCacheGroup("prefix")).resolves.toBeUndefined();

    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ namespace: "prefix", keyPrefix: "prefix" }),
      "Redis Cache INVALIDATE Error",
    );
  });

  it("swallows redis.del non-Error rejection without throwing", async () => {
    mockedRedis.scan.mockResolvedValueOnce([0, ["prefix:key"]]);
    mockedRedis.del.mockRejectedValueOnce({ rawCode: "DEL_FAILED" });

    await expect(invalidateCacheGroup("prefix")).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        namespace: "prefix",
        keyPrefix: "prefix",
        err: { rawCode: "DEL_FAILED" },
      }),
      "Redis Cache INVALIDATE Error",
    );
  });
});

describe("getWithSWR", () => {
  beforeEach(() => {
    // Reset, not clear: a queued mockResolvedValueOnce from one test must not be spent by the next.
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(logger, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("calls fetcher and populates cache on complete cache miss (null in redis)", async () => {
    mockedRedis.get.mockResolvedValueOnce(null);
    mockedRedis.set.mockResolvedValueOnce("OK");

    const fetcher = vi.fn().mockResolvedValue({ count: 1 });
    const result = await swr("test:key", fetcher, { staleTimeSeconds: 1 });

    expect(result).toEqual({ count: 1 });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(mockedRedis.set).toHaveBeenCalledWith(
      "test:key",
      expect.objectContaining({ data: { count: 1 } }),
      { ex: 86400 },
    );
  });

  it("treats falsy-but-defined cached values (0, empty string, false) as valid cache hits and skips fetcher", async () => {
    const falsyCases = [
      { key: "test:zero", value: 0 },
      { key: "test:empty_str", value: "" },
      { key: "test:false_bool", value: false },
    ];

    for (const { key, value } of falsyCases) {
      mockedRedis.get.mockResolvedValueOnce(envelope(value, Date.now()));

      const fetcher = vi.fn();
      const result = await swr(key, fetcher, { staleTimeSeconds: 30 });

      expect(result).toBe(value);
      expect(fetcher).not.toHaveBeenCalled();
    }
  });

  it("serves a cached null as an answer instead of reading the source again", async () => {
    mockedRedis.get.mockResolvedValueOnce(envelope(null, Date.now()));

    const fetcher = vi.fn().mockResolvedValue("new_data");
    const result = await swr<string | null>("test:empty_data", fetcher, { staleTimeSeconds: 30 });

    expect(result).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("treats cached payloads with missing/zero fetchedAt as a cache miss and calls fetcher", async () => {
    mockedRedis.get.mockResolvedValueOnce({ s: 1, tv: null, data: "old_data", fetchedAt: 0 });
    mockedRedis.set.mockResolvedValueOnce("OK");

    const fetcher = vi.fn().mockResolvedValue("refreshed_data");
    const result = await swr("test:zero_fetched_at", fetcher, { staleTimeSeconds: 30 });

    expect(result).toBe("refreshed_data");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  describe("staleTimeMs boundary precision (strictly > threshold is stale)", () => {
    const baseNow = 1_000_000;

    it("returns fresh data without background fetch when age is just under threshold (29,999ms)", async () => {
      vi.setSystemTime(baseNow);
      mockedRedis.get.mockResolvedValueOnce(envelope("data_just_under", baseNow - 29_999));

      const fetcher = vi.fn().mockResolvedValue("background_data");
      const result = await swr("test:boundary", fetcher, { staleTimeSeconds: 30 });

      expect(result).toBe("data_just_under");
      await vi.runAllTimersAsync();
      expect(fetcher).not.toHaveBeenCalled();
    });

    it("returns fresh data without background fetch when age is exactly at threshold (30,000ms)", async () => {
      vi.setSystemTime(baseNow);
      mockedRedis.get.mockResolvedValueOnce(envelope("data_exact_boundary", baseNow - 30_000));

      const fetcher = vi.fn().mockResolvedValue("background_data");
      const result = await swr("test:boundary", fetcher, { staleTimeSeconds: 30 });

      expect(result).toBe("data_exact_boundary");
      await vi.runAllTimersAsync();
      expect(fetcher).not.toHaveBeenCalled();
    });

    it("returns stale data immediately and triggers background fetch when age is just over threshold (30,001ms)", async () => {
      vi.setSystemTime(baseNow);
      mockedRedis.get.mockResolvedValueOnce(envelope("data_just_over", baseNow - 30_001));
      mockedRedis.set.mockResolvedValueOnce("OK");

      const fetcher = vi.fn().mockResolvedValue("fresh_refreshed_data");
      const result = await swr("test:boundary", fetcher, { staleTimeSeconds: 30 });

      expect(result).toBe("data_just_over");

      await vi.runAllTimersAsync();

      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(mockedRedis.set).toHaveBeenCalledWith(
        "test:boundary",
        expect.objectContaining({ s: 1, data: "fresh_refreshed_data", fetchedAt: baseNow }),
        { ex: 86400 },
      );
    });
  });

  it("applies default options (staleTimeSeconds: 30, ttlSeconds: 86400) when options argument is omitted", async () => {
    mockedRedis.get.mockResolvedValueOnce(null);
    mockedRedis.set.mockResolvedValueOnce("OK");

    const fetcher = vi.fn().mockResolvedValue("default_options_data");
    const result = await swr("test:defaults", fetcher);

    expect(result).toBe("default_options_data");
    expect(mockedRedis.set).toHaveBeenCalledWith(
      "test:defaults",
      expect.objectContaining({ data: "default_options_data" }),
      { ex: 86400 },
    );
  });

  it("respects custom ttlSeconds option on cache miss", async () => {
    mockedRedis.get.mockResolvedValueOnce(null);
    mockedRedis.set.mockResolvedValueOnce("OK");

    const fetcher = vi.fn().mockResolvedValue({ count: 1 });
    const result = await swr("test:key", fetcher, { ttlSeconds: 3600 });

    expect(result).toEqual({ count: 1 });
    expect(mockedRedis.set).toHaveBeenCalledWith(
      "test:key",
      expect.objectContaining({ data: { count: 1 } }),
      { ex: 3600 },
    );
  });

  it("returns cached data without calling fetcher on a fresh hit", async () => {
    mockedRedis.get.mockResolvedValueOnce(envelope({ count: 1 }, Date.now()));

    const fetcher = vi.fn().mockResolvedValue({ count: 2 });
    const result = await swr("test:key", fetcher, { staleTimeSeconds: 30 });

    expect(result).toEqual({ count: 1 });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("returns stale data immediately and refreshes in the background", async () => {
    const staleFetchedAt = Date.now() - 5000;
    mockedRedis.get.mockResolvedValueOnce(envelope({ count: 1 }, staleFetchedAt));
    mockedRedis.set.mockResolvedValueOnce("OK");

    const fetcher = vi.fn().mockResolvedValue({ count: 2 });
    const result = await swr("test:key", fetcher, { staleTimeSeconds: 1 });

    expect(result).toEqual({ count: 1 });

    await vi.runAllTimersAsync();

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(mockedRedis.set).toHaveBeenCalledWith(
      "test:key",
      expect.objectContaining({ data: { count: 2 } }),
      { ex: 86400 },
    );
  });

  it("handles background refresh failure gracefully without throwing unhandled rejection", async () => {
    const staleFetchedAt = Date.now() - 5000;
    mockedRedis.get.mockResolvedValueOnce(envelope({ count: 1 }, staleFetchedAt));

    const fetcher = vi.fn().mockRejectedValue(new Error("Background fetch failed"));
    const result = await swr("test:key", fetcher, { staleTimeSeconds: 1 });

    expect(result).toEqual({ count: 1 });

    await expect(vi.runAllTimersAsync()).resolves.toBeDefined();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ namespace: "test", keyPrefix: "test:key" }),
      "Redis SWR Background Fetch Error",
    );
  });

  it("coalesces 20 concurrent cold-key reads into a single fetcher call", async () => {
    mockedRedis.get.mockResolvedValue(null);
    mockedRedis.set.mockResolvedValue("OK");

    const fetcher = vi.fn(async () => {
      await Promise.resolve();
      await Promise.resolve();
      return { count: 1 };
    });

    const results = await Promise.all(
      Array.from({ length: 20 }, () => swr("test:stampede", fetcher)),
    );

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(results).toEqual(Array.from({ length: 20 }, () => ({ count: 1 })));
  });

  it("gives every coalesced caller its own copy so one caller cannot mutate another's result", async () => {
    mockedRedis.get.mockResolvedValue(null);
    mockedRedis.set.mockResolvedValue("OK");

    const fetcher = vi.fn(async () => {
      await Promise.resolve();
      await Promise.resolve();
      return { items: [{ id: "sig_1" }] };
    });

    const [first, second] = await Promise.all([
      swr("test:alias", fetcher),
      swr("test:alias", fetcher),
    ]);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });

  it("clears the in-flight entry when the fetcher rejects so the next caller retries", async () => {
    mockedRedis.get.mockResolvedValue(null);
    mockedRedis.set.mockResolvedValue("OK");

    const fetcher = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("db down"))
      .mockResolvedValueOnce("recovered");

    await expect(swr("test:poison", fetcher)).rejects.toThrow("db down");
    await expect(swr("test:poison", fetcher)).resolves.toBe("recovered");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("skips the background fetch when another worker already holds the revalidation lock", async () => {
    mockedRedis.get.mockResolvedValue(envelope({ count: 1 }, Date.now() - 60_000));
    mockedRedis.set.mockResolvedValue(null);

    const fetcher = vi.fn().mockResolvedValue({ count: 2 });
    const result = await swr("test:lock-held", fetcher, { staleTimeSeconds: 1 });

    expect(result).toEqual({ count: 1 });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("releases the revalidation lock after a successful background refresh", async () => {
    mockedRedis.get.mockResolvedValue(envelope({ count: 1 }, Date.now() - 60_000));
    mockedRedis.set.mockResolvedValue("OK");

    const fetcher = vi.fn().mockResolvedValue({ count: 2 });
    await swr("test:lock-released", fetcher, { staleTimeSeconds: 1 });
    await vi.runAllTimersAsync();

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(mockedRedis.del).toHaveBeenCalledWith(expect.stringContaining("lock:swr:"));
  });

  it("falls back to a direct fetcher call when redis.get throws standard Error", async () => {
    mockedRedis.get.mockRejectedValueOnce(new Error("Redis down"));
    mockedRedis.set.mockResolvedValueOnce("OK");

    const fetcher = vi.fn().mockResolvedValue({ count: 3 });
    const result = await swr("test:error_key", fetcher, { staleTimeSeconds: 1 });

    expect(result).toEqual({ count: 3 });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ namespace: "test", keyPrefix: "test:error_key" }),
      "Redis SWR GET Error",
    );
  });

  it("falls back to a direct fetcher call when redis.get throws non-Error value", async () => {
    mockedRedis.get.mockRejectedValueOnce("Non-Error redis get failure");
    mockedRedis.set.mockResolvedValueOnce("OK");

    const fetcher = vi.fn().mockResolvedValue({ count: 3 });
    const result = await swr("test:non_error_key", fetcher, { staleTimeSeconds: 1 });

    expect(result).toEqual({ count: 3 });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        namespace: "test",
        keyPrefix: "test:non_error_key",
        err: "Non-Error redis get failure",
      }),
      "Redis SWR GET Error",
    );
  });

  it("returns fresh data even if the subsequent synchronous redis.set throws standard Error", async () => {
    mockedRedis.get.mockResolvedValueOnce(null);
    mockedRedis.set.mockRejectedValueOnce(new Error("Redis down"));

    const fetcher = vi.fn().mockResolvedValue({ count: 4 });
    const result = await swr("test:key", fetcher, { staleTimeSeconds: 1 });

    expect(result).toEqual({ count: 4 });
    // The value the fetcher produced is handed back even though nothing was stored, so a Redis
    // write outage costs one read, not two.
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ namespace: "test", keyPrefix: "test:key" }),
      "Redis Cache SET Error",
    );
  });

  it("returns fresh data even if the subsequent synchronous redis.set throws non-Error value", async () => {
    mockedRedis.get.mockResolvedValueOnce(null);
    mockedRedis.set.mockRejectedValueOnce("Non-Error set rejection");

    const fetcher = vi.fn().mockResolvedValue({ count: 5 });
    const result = await swr("test:key", fetcher, { staleTimeSeconds: 1 });

    expect(result).toEqual({ count: 5 });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        namespace: "test",
        keyPrefix: "test:key",
        err: "Non-Error set rejection",
      }),
      "Redis Cache SET Error",
    );
  });

  it("revives a tagged Date stored by an earlier write", async () => {
    const originalDate = new Date("2026-08-27T02:00:00.000Z");
    mockedRedis.get.mockResolvedValueOnce(
      envelope({ scheduledAt: { __t: "date", v: originalDate.toISOString() } }, Date.now()),
    );

    const fetcher = vi.fn();
    const result = await swr<{ scheduledAt: Date }>("test:key", fetcher, {
      staleTimeSeconds: 30,
    });

    expect(result.scheduledAt).toBeInstanceOf(Date);
    expect(result.scheduledAt.getTime()).toBe(originalDate.getTime());
  });

  it("safely serializes and revives BigInt payloads in getWithSWR without JSON.stringify errors", async () => {
    mockedRedis.get.mockResolvedValueOnce(null);
    mockedRedis.set.mockResolvedValueOnce("OK");

    const originalDate = new Date("2026-10-20T00:00:00.000Z");
    const testData = {
      items: [
        {
          id: "sig_123",
          deterministicRank: 0n,
          amountMinor: 12500000n,
          occurredAt: originalDate,
        },
      ],
      nextCursor: null,
    };

    const fetcher = vi.fn().mockResolvedValue(testData);
    const result = await swr("signals:feed:org1", fetcher, { staleTimeSeconds: 15 });

    expect(result).toEqual(testData);
    expect(mockedRedis.set).toHaveBeenCalledTimes(1);

    // Verify the payload passed to redis.set can be serialized by JSON.stringify (Upstash's internal serializer)
    const firstCall = mockedRedis.set.mock.calls[0];
    expect(firstCall).toBeDefined();
    const setCallPayload = firstCall?.[1];
    expect(() => JSON.stringify(setCallPayload)).not.toThrow();

    // Now test cache HIT with revived BigInts and Dates
    const storedData = readField(setCallPayload, "data");
    mockedRedis.get.mockResolvedValueOnce(
      envelope(JSON.parse(JSON.stringify(storedData)), Date.now()),
    );

    const cachedHitResult = await swr<typeof testData>("signals:feed:org1", vi.fn(), {
      staleTimeSeconds: 30,
    });

    const firstItem = cachedHitResult.items[0];
    expect(firstItem).toBeDefined();
    expect(firstItem?.deterministicRank).toBe(0n);
    expect(firstItem?.amountMinor).toBe(12500000n);
    expect(firstItem?.occurredAt).toBeInstanceOf(Date);
    expect(firstItem?.occurredAt.getTime()).toBe(originalDate.getTime());
  });
});

describe("getCachedSWRData", () => {
  beforeEach(() => {
    // Reset, not clear: a queued mockResolvedValueOnce from one test must not be spent by the next.
    vi.resetAllMocks();
  });

  it("returns the payload stored inside the SWR envelope", async () => {
    mockedRedis.get.mockResolvedValueOnce(envelope([{ id: "org_1" }], 1_700_000_000_000));

    expect(await getCachedSWRData<unknown[]>("auth:orgs:abc", anySpec())).toEqual([
      { id: "org_1" },
    ]);
  });

  it("returns null for a raw value that has no envelope, so readers do not act on stale shape", async () => {
    mockedRedis.get.mockResolvedValueOnce([{ id: "org_1" }]);

    expect(await getCachedSWRData<unknown[]>("auth:orgs:abc", anySpec())).toBeNull();
  });

  it("returns null when Redis is unavailable", async () => {
    mockedRedis.get.mockRejectedValueOnce(new Error("Upstash down"));
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});

    expect(await getCachedSWRData<unknown[]>("auth:orgs:abc", anySpec())).toBeNull();
    expect(warn).toHaveBeenCalled();
  });
});

describe("primeSWRData", () => {
  beforeEach(() => {
    // Reset, not clear: a queued mockResolvedValueOnce from one test must not be spent by the next.
    vi.resetAllMocks();
  });

  it("serves an entry written by setCachedData to an SWR reader, because both write one envelope", async () => {
    const store = new Map<string, unknown>();
    mockedRedis.get.mockImplementation(async (key: string) => store.get(key) ?? null);
    mockedRedis.set.mockImplementation(async (key: string, value: unknown) => {
      store.set(key, value);
      return "OK";
    });

    await setCachedData("signals:feed:org9", { items: [], nextCursor: null }, anySpec());
    const fetcher = vi.fn();

    const result = await swr<{ items: unknown[]; nextCursor: null }>("signals:feed:org9", fetcher, {
      staleTimeSeconds: 30,
    });

    expect(fetcher).not.toHaveBeenCalled();
    expect(result).toEqual({ items: [], nextCursor: null });
  });

  it("serves a primed key as a fresh hit without invoking the fetcher", async () => {
    const store = new Map<string, unknown>();
    mockedRedis.get.mockImplementation(async (key: string) => store.get(key) ?? null);
    mockedRedis.set.mockImplementation(async (key: string, value: unknown) => {
      store.set(key, value);
      return "OK";
    });

    await primeSWRData("signals:feed:org9", { items: [], nextCursor: null }, anySpec(), 300);
    const fetcher = vi.fn();

    const result = await swr<{ items: unknown[]; nextCursor: null }>("signals:feed:org9", fetcher, {
      staleTimeSeconds: 30,
    });

    expect(fetcher).not.toHaveBeenCalled();
    expect(result).toEqual({ items: [], nextCursor: null });
  });

  it("round-trips BigInt through the prime envelope", async () => {
    const store = new Map<string, unknown>();
    mockedRedis.get.mockImplementation(async (key: string) => store.get(key) ?? null);
    mockedRedis.set.mockImplementation(async (key: string, value: unknown) => {
      store.set(key, JSON.parse(JSON.stringify(value)));
      return "OK";
    });

    await primeSWRData("briefings:summary:org9", { totalMinor: 0n, currency: "USD" }, anySpec());

    const revived = await swr<{ totalMinor: bigint; currency: string }>(
      "briefings:summary:org9",
      vi.fn(),
      { staleTimeSeconds: 30 },
    );

    expect(revived.totalMinor).toBe(0n);
  });
});

describe("tenant cache versioning", () => {
  let store: Map<string, unknown>;

  beforeEach(() => {
    // Reset, not clear: a queued mockResolvedValueOnce from one test must not be spent by the next.
    vi.resetAllMocks();
    vi.spyOn(logger, "warn").mockImplementation(() => {});
    store = new Map();
    mockedRedis.get.mockImplementation(async (key: string) => store.get(key) ?? null);
    mockedRedis.mget.mockImplementation(async (...keys: string[]) =>
      keys.map((key) => store.get(key) ?? null),
    );
    mockedRedis.set.mockImplementation(async (key: string, value: unknown) => {
      store.set(key, value);
      return "OK";
    });
    mockedRedis.incr.mockImplementation(async (key: string) => {
      const next = Number(store.get(key) ?? 0) + 1;
      store.set(key, next);
      return next;
    });
  });

  it("seeds a missing counter above any version an existing entry could carry", async () => {
    const version = await getTenantCacheVersion("org_brand_new");

    // Seeded from whole seconds with a million versions of headroom, not from 1: a counter lost
    // after bumps must not hand the tenant back the namespace those bumps retired.
    expect(version).toBeGreaterThan(1_000_000_000_000);
    expect(store.get("v:tenant:org_brand_new")).toBeTypeOf("number");
  });

  it("reads the counter and the entry in one round trip per tenant read", async () => {
    mockedRedis.mget.mockResolvedValueOnce([11, null]);
    mockedRedis.set.mockResolvedValue("OK");

    await swr("signals:feed:org9", async () => ({ items: ["a"] }), {
      tenantId: "org9",
      staleTimeSeconds: 60,
    });

    expect(mockedRedis.mget).toHaveBeenCalledWith("v:tenant:org9", "signals:feed:org9");
    expect(mockedRedis.mget).toHaveBeenCalledTimes(1);
    // The entry carries the version it was fetched under, so a later bump retires it.
    expect(readField(mockedRedis.set.mock.calls[0]?.[1], "tv")).toBe(12);
  });

  it("invalidates every tenant read with a single INCR and never scans the keyspace", async () => {
    const fetcher = vi.fn().mockResolvedValue({ items: ["first"] });

    await swr("signals:feed:org9", fetcher, {
      tenantId: "org9",
      staleTimeSeconds: 60,
    });
    expect(fetcher).toHaveBeenCalledTimes(1);

    const neverFetch = vi.fn();
    await swr("signals:feed:org9", neverFetch, {
      tenantId: "org9",
      staleTimeSeconds: 60,
    });
    expect(neverFetch).not.toHaveBeenCalled();

    await bumpTenantCacheVersion("org9");

    await swr("signals:feed:org9", fetcher, { tenantId: "org9", staleTimeSeconds: 60 });

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(mockedRedis.scan).not.toHaveBeenCalled();
  });

  it("refuses an entry stamped with a version the counter no longer holds", async () => {
    const first = vi.fn().mockResolvedValue({ headline: "before the bump" });
    await swr("briefings:summary:org_stale", first, {
      tenantId: "org_stale",
      staleTimeSeconds: 60,
    });

    // Another process retires the namespace. Nothing is remembered here, so the next read sees it.
    store.set("v:tenant:org_stale", 40);

    const refetch = vi.fn().mockResolvedValue({ headline: "after the bump" });
    await expect(
      swr("briefings:summary:org_stale", refetch, {
        tenantId: "org_stale",
        staleTimeSeconds: 60,
      }),
    ).resolves.toEqual({ headline: "after the bump" });
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
  });

  it("retries a failed bump and reports each failed attempt", async () => {
    const warn = vi.spyOn(logger, "warn");
    mockedRedis.incr
      .mockRejectedValueOnce(new Error("Upstash timeout"))
      .mockRejectedValueOnce(new Error("Upstash timeout"))
      .mockResolvedValueOnce(3);

    const version = await bumpTenantCacheVersion("org_retry");

    expect(mockedRedis.incr).toHaveBeenCalledTimes(3);
    expect(version).toBe(4);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "cache.bump_failed",
        organizationId: "org_retry",
        attempt: 1,
      }),
      expect.any(String),
    );
  });

  it("returns null after every bump attempt failed instead of pretending the cache moved on", async () => {
    mockedRedis.incr.mockRejectedValue(new Error("Upstash down"));

    expect(await bumpTenantCacheVersion("org_dead")).toBeNull();
    expect(mockedRedis.incr).toHaveBeenCalledTimes(3);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: "cache.bump_failed", organizationId: "org_dead" }),
      expect.any(String),
    );
  });

  it("bypasses the cache when the tenant version cannot be read so retired entries are never served", async () => {
    const fetcher = vi.fn().mockResolvedValue({ items: ["cached"] });
    await swr("signals:feed:orgFail", fetcher, {
      tenantId: "orgFail",
      staleTimeSeconds: 60,
    });

    mockedRedis.mget.mockImplementation(async () => {
      throw new Error("Upstash unreachable");
    });
    mockedRedis.set.mockClear();
    const refetch = vi.fn().mockResolvedValue({ items: ["fresh"] });

    const result = await swr<{ items: string[] }>("signals:feed:orgFail", refetch, {
      tenantId: "orgFail",
      staleTimeSeconds: 60,
    });

    expect(result).toEqual({ items: ["fresh"] });
    expect(refetch).toHaveBeenCalledTimes(1);
    // Nothing is written when the version is unknown: an unstamped entry would be read back as the
    // namespace the bump retired.
    expect(mockedRedis.set).not.toHaveBeenCalled();
  });

  it("drops every viewer variant cached for a tenant with a single bump", async () => {
    const fetcher = vi.fn().mockResolvedValue({ n: 1 });

    await swr("signals:item:orgV:sig_1:admin:usr_1", fetcher, {
      tenantId: "orgV",
      staleTimeSeconds: 60,
    });
    await swr("signals:item:orgV:sig_1:member:usr_2", fetcher, {
      tenantId: "orgV",
      staleTimeSeconds: 60,
    });
    expect(fetcher).toHaveBeenCalledTimes(2);

    await bumpTenantCacheVersion("orgV");

    const afterBump = vi.fn().mockResolvedValue({ n: 2 });
    await swr("signals:item:orgV:sig_1:admin:usr_1", afterBump, {
      tenantId: "orgV",
      staleTimeSeconds: 60,
    });

    expect(afterBump).toHaveBeenCalledTimes(1);
    expect(mockedRedis.del).not.toHaveBeenCalled();
  });
});

describe("family schema rejection", () => {
  beforeEach(() => {
    // Reset, not clear: a queued mockResolvedValueOnce from one test must not be spent by the next.
    vi.resetAllMocks();
    vi.spyOn(logger, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A session-shaped family: an empty `role` is not identity, so such a payload is rejected. */
  const spec = {
    schema: z.object({ id: z.string(), role: z.string().min(1) }),
    shapeVersion: 1,
    family: "testSession",
  };

  /** A payload that satisfies the type of the family but violates its schema. */
  const badSession = { id: "usr_1", role: "" };

  it("serves a payload that satisfies the family schema", async () => {
    mockedRedis.get.mockResolvedValueOnce(envelope({ id: "usr_1", role: "owner" }, Date.now()));

    expect(await getCachedData("auth:session:v2:abc", spec)).toEqual({
      id: "usr_1",
      role: "owner",
    });
  });

  it("rejects a payload that violates the family schema and reads as a miss", async () => {
    mockedRedis.get.mockResolvedValueOnce(envelope(badSession, Date.now()));

    expect(await getCachedData("auth:session:v2:abc", spec)).toBeNull();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: "cache.decode_reject", reason: "schema" }),
      expect.any(String),
    );
  });

  it("rejects an entry written under a different shape version", async () => {
    mockedRedis.get.mockResolvedValueOnce({
      ...envelope({ id: "usr_1", role: "owner" }, Date.now()),
      s: 9,
    });

    expect(await getCachedData("auth:session:v2:abc", spec)).toBeNull();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: "cache.decode_reject", reason: "shape" }),
      expect.any(String),
    );
  });

  it("refuses to store a payload that violates the family schema", async () => {
    mockedRedis.set.mockResolvedValueOnce("OK");

    await setCachedData("auth:session:v2:abc", badSession, spec, 180);

    expect(mockedRedis.set).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: "cache.encode_skip", reason: "schema" }),
      expect.any(String),
    );
  });

  it("revalidates from the source when a stored payload fails its schema", async () => {
    mockedRedis.get.mockResolvedValueOnce(envelope(badSession, Date.now()));
    mockedRedis.set.mockResolvedValue("OK");

    const fetcher = vi.fn().mockResolvedValue({ id: "usr_1", role: "admin" });
    const result = await getWithSWR("auth:session:v2:abc", fetcher, {
      staleTimeSeconds: 30,
      cache: spec,
    });

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ id: "usr_1", role: "admin" });
  });
});
