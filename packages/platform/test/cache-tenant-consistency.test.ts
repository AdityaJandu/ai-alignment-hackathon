import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { loadCacheInstance } from "./cache-instance";
import { createStore, storeKeys } from "./fake-redis";

/** The tenant tests only need the shape to be valid; the defects they pin are about versions. */
const itemsSpec = {
  schema: z.looseObject({ items: z.array(z.string()) }),
  shapeVersion: 1,
  family: "testTenant",
};

const feedOptions = { tenantId: "org1", ttlSeconds: 300, cache: itemsSpec };

describe("cache read-your-writes across processes", () => {
  it("serves a fresh read on another replica immediately after a bump", async () => {
    const store = createStore();
    const replicaA = await loadCacheInstance(store);
    const replicaB = await loadCacheInstance(store);

    const first = await replicaB.cache.getWithSWR(
      "signals:feed:org1",
      async () => ({ items: ["dismissed-signal"] }),
      feedOptions,
    );
    expect(first.items).toEqual(["dismissed-signal"]);

    await replicaA.cache.bumpTenantCacheVersion("org1");

    const afterBump = await replicaB.cache.getWithSWR(
      "signals:feed:org1",
      async () => ({ items: [] }),
      feedOptions,
    );

    expect(afterBump.items).toEqual([]);
  });

  it("never resurrects a retired namespace when the tenant counter is lost", async () => {
    const store = createStore();
    const replica = await loadCacheInstance(store);

    await replica.cache.getWithSWR(
      "briefings:summary:org1",
      async () => ({ items: ["before-any-bump"] }),
      feedOptions,
    );
    await replica.cache.bumpTenantCacheVersion("org1");
    await replica.cache.getWithSWR(
      "briefings:summary:org1",
      async () => ({ items: ["after-bump"] }),
      feedOptions,
    );

    store.delete("v:tenant:org1");

    const afterCounterLoss = await replica.cache.getWithSWR(
      "briefings:summary:org1",
      async () => ({ items: ["re-read"] }),
      feedOptions,
    );

    expect(afterCounterLoss.items).toEqual(["re-read"]);
  });

  it("does not let a reader starting after a bump join the pre-bump fetch", async () => {
    const store = createStore();
    const replicaA = await loadCacheInstance(store);
    const replicaB = await loadCacheInstance(store);
    let releaseFetch = (): void => {};
    const fetchStarted = new Promise<void>((resolve) => {
      releaseFetch = resolve;
    });

    const slow = replicaB.cache.getWithSWR(
      "signals:feed:org7",
      async () => {
        releaseFetch();
        await new Promise((resolve) => setTimeout(resolve, 5));
        return { items: ["fetched-before-bump"] };
      },
      { tenantId: "org7", ttlSeconds: 300, cache: itemsSpec },
    );
    await fetchStarted;
    await replicaA.cache.bumpTenantCacheVersion("org7");
    await slow;

    const afterBump = await replicaB.cache.getWithSWR(
      "signals:feed:org7",
      async () => ({ items: ["fresh"] }),
      { tenantId: "org7", ttlSeconds: 300, cache: itemsSpec },
    );

    expect(afterBump.items).toEqual(["fresh"]);
  });
});

describe("cache bump durability", () => {
  it("retries a failed version bump instead of swallowing it", async () => {
    const store = createStore();
    const replica = await loadCacheInstance(store);
    const warn = vi.spyOn(replica.cache.logger, "warn");
    replica.handle.fail("incr", 2);

    const version = await replica.cache.bumpTenantCacheVersion("org1");

    expect(replica.handle.commands.filter((entry) => entry.startsWith("incr:"))).toHaveLength(3);
    expect(version).not.toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: "cache.bump_failed", organizationId: "org1" }),
      expect.any(String),
    );
  });

  it("reports a bump that never succeeded instead of returning quietly", async () => {
    const store = createStore();
    const replica = await loadCacheInstance(store);
    const warn = vi.spyOn(replica.cache.logger, "warn");
    replica.handle.fail("incr", 3);

    const version = await replica.cache.bumpTenantCacheVersion("org1");

    expect(version).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: "cache.bump_failed", organizationId: "org1" }),
      expect.any(String),
    );
  });
});

describe("cache Redis outage fallback", () => {
  it("falls back to the source and caches nothing when Redis is unreachable", async () => {
    const store = createStore();
    const replica = await loadCacheInstance(store);
    replica.handle.fail("mget");
    replica.handle.fail("set");

    const value = await replica.cache.getWithSWR(
      "signals:feed:org9",
      async () => ({ items: ["from-postgres"] }),
      feedOptions,
    );

    expect(value.items).toEqual(["from-postgres"]);
    expect(storeKeys(store)).toEqual([]);
  });
});
