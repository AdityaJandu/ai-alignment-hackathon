import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

// Mock the underlying redis client BEFORE importing the module under test, matching cache.test.ts.
const redisMock = vi.hoisted(() => ({
  mget: vi.fn<(...args: string[]) => Promise<unknown[]>>(),
  set: vi.fn<(...args: [key: string, value: unknown, options?: unknown]) => Promise<unknown>>(),
}));

vi.mock("../src/redis", () => ({ isRedisConfigured: true, redis: redisMock }));

import { cacheSpecFor, getManyCachedData, setCachedData } from "../src/cache";

/**
 * `getManyCachedData` is the multi-key counterpart of `getCachedData`: one round trip, every hit
 * decoded and validated against its family spec, misses and rejected payloads simply absent.
 */

const spec = cacheSpecFor<{ id: string; at: Date }>(
  "manyFamily",
  1,
  z.object({ id: z.string(), at: z.date() }),
);

describe("getManyCachedData", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reads every key in one MGET and returns only decoded, valid hits", async () => {
    await setCachedData("fam:a", { id: "a", at: new Date("2026-10-27T10:00:00.000Z") }, spec, 60);
    await setCachedData("fam:b", { id: "b", at: new Date("2026-10-27T11:00:00.000Z") }, spec, 60);
    const envelopeA = redisMock.set.mock.calls[0]?.[1];
    redisMock.mget.mockResolvedValue([envelopeA, null]);

    const result = await getManyCachedData(["fam:a", "fam:missing"], spec);

    expect(redisMock.mget).toHaveBeenCalledTimes(1);
    expect(redisMock.mget).toHaveBeenCalledWith("fam:a", "fam:missing");
    expect(result.size).toBe(1);
    const hit = result.get("fam:a");
    expect(hit?.id).toBe("a");
    expect(hit?.at).toBeInstanceOf(Date);
    expect(result.has("fam:missing")).toBe(false);
  });

  it("returns an empty map when redis fails, so callers fall back to the source of truth", async () => {
    redisMock.mget.mockRejectedValue(new Error("redis down"));

    const result = await getManyCachedData(["fam:a"], spec);

    expect(result.size).toBe(0);
  });

  it("skips the round trip entirely for an empty key list", async () => {
    const result = await getManyCachedData([], spec);

    expect(result.size).toBe(0);
    expect(redisMock.mget).not.toHaveBeenCalled();
  });
});
