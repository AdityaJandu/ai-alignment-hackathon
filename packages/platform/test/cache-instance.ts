import { vi } from "vitest";
import { createFakeRedis, type FakeRedisHandle, type StoredEntry } from "./fake-redis";

type CacheModule = typeof import("../src/cache");

/**
 * Loads a fresh copy of the cache module against one shared keyspace.
 *
 * A fresh copy means fresh in-process state (in-flight fetches, pending locks), which is what a
 * second server process looks like: separate memory, one Redis. Two handles over one store are two
 * replicas; pass `configured: false` to model a process with no Redis credentials at all.
 */
export async function loadCacheInstance(
  store: Map<string, StoredEntry>,
  configured = true,
): Promise<{ cache: CacheModule; handle: FakeRedisHandle }> {
  vi.resetModules();
  const handle = createFakeRedis(store);
  vi.doMock("../src/redis", () => ({ isRedisConfigured: configured, redis: handle.client }));
  const cache = await import("../src/cache");
  return { cache, handle };
}
