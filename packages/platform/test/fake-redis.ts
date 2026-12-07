export type StoredEntry = { payload: string; expireAt: number };

type FakeCommand = "get" | "mget" | "set" | "del" | "incr" | "scan";

/** The commands `cache.ts` actually issues. Mocking at this seam keeps the fake honest. */
export type FakeRedisClient = {
  get(key: string): Promise<unknown>;
  mget(...keys: string[]): Promise<unknown[]>;
  set(key: string, value: unknown, options?: { ex?: number; nx?: boolean }): Promise<"OK" | null>;
  incr(key: string): Promise<number>;
  del(...keys: string[]): Promise<number>;
  scan(cursor: number, options?: { match?: string; count?: number }): Promise<[number, string[]]>;
};

export type FakeRedisHandle = {
  client: FakeRedisClient;
  /** Makes the next `times` calls of that command reject, so retry paths can be exercised. */
  fail: (command: FakeCommand, times?: number) => void;
  /** One entry per executed command, so tests can assert the round trips a read costs. */
  commands: string[];
  store: Map<string, StoredEntry>;
};

/**
 * In-memory stand-in for the Upstash REST client, sharing one keyspace between instances.
 *
 * Values round-trip through JSON exactly like the HTTP client does, so a payload that survives
 * this fake survives Redis, and a `Date` or `bigint` that does not survive here will not survive
 * the real thing either. Two handles over one store model two server processes.
 */
export function createFakeRedis(store: Map<string, StoredEntry> = new Map()): FakeRedisHandle {
  const failures = new Map<FakeCommand, number>();
  const commands: string[] = [];

  function fail(command: FakeCommand, times = 1): void {
    failures.set(command, (failures.get(command) ?? 0) + times);
  }

  function record(command: FakeCommand, key: string): void {
    commands.push(`${command}:${key}`);
    const remaining = failures.get(command);
    if (!remaining) return;
    if (remaining > 1) failures.set(command, remaining - 1);
    else failures.delete(command);
    throw new Error(`fake redis ${command} failed for ${key}`);
  }

  function read(key: string): unknown {
    const entry = store.get(key);
    if (!entry) return null;
    if (entry.expireAt !== 0 && entry.expireAt <= Date.now()) {
      store.delete(key);
      return null;
    }
    return JSON.parse(entry.payload);
  }

  const client: FakeRedisClient = {
    async get(key: string) {
      record("get", key);
      return read(key);
    },

    async mget(...keys: string[]) {
      record("mget", keys.join(","));
      return keys.map((key) => read(key));
    },

    async set(key: string, value: unknown, options?: { ex?: number; nx?: boolean }) {
      record("set", key);
      if (options?.nx && store.has(key)) return null;
      store.set(key, {
        payload: JSON.stringify(value),
        expireAt: options?.ex ? Date.now() + options.ex * 1000 : 0,
      });
      return "OK";
    },

    async incr(key: string) {
      record("incr", key);
      const next = Number(read(key) ?? 0) + 1;
      store.set(key, { payload: JSON.stringify(next), expireAt: 0 });
      return next;
    },

    async del(...keys: string[]) {
      record("del", keys.join(","));
      let removed = 0;
      for (const key of keys) {
        if (store.delete(key)) removed += 1;
      }
      return removed;
    },

    async scan(cursor: number, options?: { match?: string }) {
      record("scan", String(cursor));
      const pattern = options?.match ?? "*";
      const suffix = pattern.endsWith("*") ? pattern.slice(0, -1) : null;
      const matched = [...store.keys()].filter((key) =>
        suffix === null ? pattern === key : key.startsWith(suffix),
      );
      return [0, matched];
    },
  };

  return { client, fail, commands, store };
}

/** Shared keyspace for a two-replica test. */
export function createStore(): Map<string, StoredEntry> {
  return new Map();
}

export function storeKeys(store: Map<string, StoredEntry>): string[] {
  return [...store.keys()].sort();
}
