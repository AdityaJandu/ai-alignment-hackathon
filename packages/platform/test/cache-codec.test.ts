import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { loadCacheInstance } from "./cache-instance";
import { createStore, storeKeys } from "./fake-redis";

type Payload = {
  startedAt: string;
  renderedAt: Date;
  amountMinor: bigint;
  legacyMarker: string;
  tagged: { __t: string; v: string };
  nested: { list: (null | string | { ok: boolean })[] };
};

/** Asserts exactly the types the codec must preserve; anything unlisted passes through. */
const payloadSchema = z.looseObject({
  startedAt: z.string(),
  renderedAt: z.date(),
  amountMinor: z.bigint(),
  legacyMarker: z.string(),
  tagged: z.looseObject({ __t: z.string(), v: z.string() }),
  nested: z.looseObject({
    list: z.array(z.union([z.null(), z.string(), z.looseObject({ ok: z.boolean() })])),
  }),
});

const feedOptions = {
  tenantId: "org1",
  ttlSeconds: 300,
  cache: { schema: payloadSchema, shapeVersion: 1, family: "testCodec" },
};

function payload(): Payload {
  return {
    /** Provider timestamps that the schema deliberately stores as text must stay text. */
    startedAt: "2026-10-19T10:00:00.000Z",
    renderedAt: new Date("2026-10-19T10:00:00.000Z"),
    amountMinor: 9007199254740993n,
    legacyMarker: "__bigint:123",
    tagged: { __t: "date", v: "2026-01-01T00:00:00.000Z" },
    nested: { list: [null, "", { ok: true }] },
  };
}

describe("cache value codec", () => {
  it("returns exactly what was stored, including types, on a cache hit", async () => {
    const store = createStore();
    const replica = await loadCacheInstance(store);
    const original = payload();

    await replica.cache.getWithSWR<Payload>(
      "synced:records:org1",
      async () => original,
      feedOptions,
    );
    const revived = await replica.cache.getWithSWR<Payload>(
      "synced:records:org1",
      async () => {
        throw new Error("must not re-fetch a cached key");
      },
      feedOptions,
    );

    expect(revived).toEqual(original);
    expect(revived.startedAt).toEqual("2026-10-19T10:00:00.000Z");
    expect(revived.renderedAt).toBeInstanceOf(Date);
    expect(revived.amountMinor).toBe(9007199254740993n);
    expect(revived.legacyMarker).toBe("__bigint:123");
    expect(revived.tagged).toEqual({ __t: "date", v: "2026-01-01T00:00:00.000Z" });
  });

  it("returns the same value whether Redis is configured or not", async () => {
    const withRedis = await loadCacheInstance(createStore());
    const withoutRedis = await loadCacheInstance(createStore(), false);
    const original = payload();

    const cached = await withRedis.cache.getWithSWR<Payload>(
      "synced:records:org2",
      async () => original,
      feedOptions,
    );
    const direct = await withoutRedis.cache.getWithSWR<Payload>(
      "synced:records:org2",
      async () => original,
      feedOptions,
    );

    expect(cached).toEqual(direct);
  });

  it("refuses to cache a value Redis cannot represent", async () => {
    const store = createStore();
    const replica = await loadCacheInstance(store);
    const warn = vi.spyOn(replica.cache.logger, "warn");

    const value = await replica.cache.getWithSWR(
      "synced:records:org3",
      async () => ({ label: "ok", lookup: new Map([["a", 1]]) }),
      {
        tenantId: "org3",
        ttlSeconds: 300,
        cache: {
          schema: z.looseObject({ label: z.string(), lookup: z.unknown() }),
          shapeVersion: 1,
          family: "testUncacheable",
        },
      },
    );

    expect(value.label).toBe("ok");
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: "cache.encode_skip", reason: "uncacheable" }),
      expect.any(String),
    );
    // The tenant counter is seeded by the read; only the payload entry must be absent.
    expect(storeKeys(store).filter((key) => !key.startsWith("v:tenant:"))).toEqual([]);
  });
});
