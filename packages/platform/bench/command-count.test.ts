import { describe, expect, it } from "vitest";
import { z } from "zod";
import { loadCacheInstance } from "../test/cache-instance";
import { createStore, type StoredEntry } from "../test/fake-redis";

const spec = {
  schema: z.looseObject({ items: z.array(z.string()) }),
  shapeVersion: 1,
  family: "benchFeed",
};

/** Every scenario uses its own tenant so the recorded command list names only that tenant's keys. */
function options(organizationId: string) {
  return { tenantId: organizationId, staleTimeSeconds: 60, ttlSeconds: 300, cache: spec };
}

function count(handleCommands: string[], command: string): number {
  return handleCommands.filter((entry) => entry.startsWith(`${command}:`)).length;
}

/** One entry per read path, so a change in round trips per request is visible in the numbers. */
async function scenario(store: Map<string, StoredEntry>, configured = true) {
  const replica = await loadCacheInstance(store, configured);
  const fetcher = async () => ({ items: ["sig_1"] });
  replica.handle.commands.length = 0;
  return { replica, fetcher };
}

describe("cache round trips per read", () => {
  it("counts the Redis commands each path costs", async () => {
    const store = createStore();
    const measurements: Record<string, number> = {};

    const cold = await scenario(store);
    await cold.replica.cache.getWithSWR("signals:feed:org1", cold.fetcher, options("org1"));
    // First read for a tenant that never invalidated: counter+entry, the seed, then the entry.
    measurements.coldReadWithNoCounter = cold.replica.handle.commands.length;

    const warm = await scenario(store);
    await warm.replica.cache.getWithSWR(
      "signals:feed:org1",
      async () => {
        throw new Error("a warm read must not hit the source");
      },
      options("org1"),
    );
    // One MGET answers both halves of the decision: which version is live, and what is cached.
    measurements.warmRead = warm.replica.handle.commands.length;
    measurements.warmReadMget = count(warm.replica.handle.commands, "mget");
    measurements.warmReadGet = count(warm.replica.handle.commands, "get");

    const bumped = await scenario(store);
    await bumped.replica.cache.bumpTenantCacheVersion("org1");
    const afterBump = await scenario(store);
    await afterBump.replica.cache.getWithSWR(
      "signals:feed:org1",
      afterBump.fetcher,
      options("org1"),
    );
    measurements.bump = bumped.replica.handle.commands.length;
    measurements.readAfterBump = afterBump.replica.handle.commands.length;
    measurements.scansDuringInvalidate = count(
      [...bumped.replica.handle.commands, ...afterBump.replica.handle.commands],
      "scan",
    );
    measurements.deletesDuringInvalidate = count(
      [...bumped.replica.handle.commands, ...afterBump.replica.handle.commands],
      "del",
    );

    const noRedis = await scenario(createStore(), false);
    await noRedis.replica.cache.getWithSWR("signals:feed:org9", noRedis.fetcher, options("org9"));
    measurements.readWithoutRedis = noRedis.replica.handle.commands.length;

    console.info(JSON.stringify({ itemCount: 1, ...measurements }));
  });

  it("serves a warm tenant read with exactly one Redis command", async () => {
    const store = createStore();
    const seed = await scenario(store);
    await seed.replica.cache.getWithSWR("signals:feed:org2", seed.fetcher, options("org2"));

    const warm = await scenario(store);
    await warm.replica.cache.getWithSWR(
      "signals:feed:org2",
      async () => {
        throw new Error("a warm read must not hit the source");
      },
      options("org2"),
    );

    expect(warm.replica.handle.commands).toEqual(["mget:v:tenant:org2,signals:feed:org2"]);
  });

  it("invalidates a tenant with one command and no keyspace walk", async () => {
    const store = createStore();
    const seed = await scenario(store);
    await seed.replica.cache.getWithSWR("signals:feed:org3", seed.fetcher, options("org3"));

    const replica = await scenario(store);
    await replica.replica.cache.bumpTenantCacheVersion("org3");

    expect(replica.replica.handle.commands).toEqual(["incr:v:tenant:org3"]);
  });

  it("issues no Redis command at all when Redis is not configured", async () => {
    const replica = await loadCacheInstance(createStore(), false);
    await replica.cache.getWithSWR(
      "signals:feed:org4",
      async () => ({ items: ["from-pg"] }),
      options("org4"),
    );
    expect(replica.handle.commands).toEqual([]);
  });
});
