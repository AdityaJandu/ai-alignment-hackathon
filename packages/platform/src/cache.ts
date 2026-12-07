import { z } from "zod";
import { isRedisConfigured, redis } from "./redis";

export const logger = {
  warn: (payload: Record<string, unknown>, message: string) => {
    if (process.env.NODE_ENV !== "test") {
      console.warn(`[cache] ${message}`, payload);
    }
  },
};

/**
 * Identity of one cached family: the validator its payload must satisfy, the shape version it was
 * written under, and the label used when a read rejects it. `shapeVersion` lives next to the
 * validator it describes, so a shape change cannot be forgotten.
 */
export type CacheSpec<T> = {
  schema: z.ZodType<T>;
  shapeVersion: number;
  family: string;
};

/** The part of a schema the cache layer uses: a yes-or-no answer about an untrusted payload. */
export type CacheValidator = { safeParse(data: unknown): { success: boolean } };

/**
 * Pairs a validator with the type the family already declares.
 *
 * The validator decides whether a payload is acceptable; it does not re-describe the type, so a
 * field it never mentions still reaches the caller in the shape it was stored in. Validate the
 * fields that must survive Redis as their own type — dates, bigints, enum values, required ids.
 */
export function cacheSpecFor<T>(
  family: string,
  shapeVersion: number,
  validator: CacheValidator,
): CacheSpec<T> {
  return {
    schema: z.custom<T>((data) => validator.safeParse(data).success),
    shapeVersion,
    family,
  };
}

type CacheEnvelope = {
  /** Shape version the payload was written under. */
  s: number;
  /** Tenant cache version captured when the entry was written; null for non-tenant keys. */
  tv: number | null;
  data: unknown;
  fetchedAt: number;
};

const TAG = "__t";

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === null || proto === Object.prototype;
}

function tagged(tag: string, value: unknown): Record<string, unknown> {
  return { [TAG]: tag, v: value };
}

function encodeEntries(value: Record<string, unknown>, seen: Set<object>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, encodeValue(item, seen)]),
  );
}

/**
 * Turns a value into JSON-safe data that `decodeCacheValue` can reverse exactly.
 *
 * Types are tagged instead of guessed at, so an ISO-looking string is still a string on the way
 * back. Anything JSON cannot carry faithfully throws at write time, which makes the caller skip
 * the cache entry rather than store a corrupted one.
 */
export function encodeCacheValue(value: unknown): unknown {
  return encodeValue(value, new Set());
}

function encodeValue(value: unknown, seen: Set<object>): unknown {
  if (value === null || value === undefined) return null;

  if (typeof value === "string" || typeof value === "boolean") return value;

  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("non-finite number is not cacheable");
    return value;
  }

  if (typeof value === "bigint") return tagged("bigint", value.toString());

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new Error("invalid Date is not cacheable");
    return tagged("date", value.toISOString());
  }

  if (Array.isArray(value)) return value.map((item) => encodeValue(item, seen));

  if (typeof value === "object") {
    if (!isPlainRecord(value))
      throw new Error("only plain objects, arrays and primitives are cacheable");
    if (seen.has(value)) throw new Error("cyclic payloads are not cacheable");
    seen.add(value);
    // A payload that already carries `__t` is user-influenced JSON (`signals.metadata`), so it is
    // escaped rather than mistaken for an encoding tag.
    const encoded = Object.hasOwn(value, TAG)
      ? tagged("obj", encodeEntries(value, seen))
      : encodeEntries(value, seen);
    seen.delete(value);
    return encoded;
  }

  throw new Error(`${typeof value} is not cacheable`);
}

/**
 * Decodes the contents of an escaped payload object. Its own top-level `__t` is user data, so it is
 * never read as a tag; tags nested deeper are still real encodings.
 */
function decodeAsData(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(decodeValue);
  if (!isPlainRecord(value)) return value;
  return decodeEntries(value);
}

function decodeEntries(value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decodeValue(item)]));
}

/** Reverses `encodeCacheValue`. Throws on an unusable tag so the read falls back to the source. */
export function decodeCacheValue(value: unknown): unknown {
  return decodeValue(value);
}

function decodeValue(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(decodeValue);
  if (!isPlainRecord(value)) return value;

  const tag = value[TAG];
  if (tag === undefined) return decodeEntries(value);
  if (typeof tag !== "string") return decodeEntries(value);

  const payload = value.v;
  if (tag === "obj") return decodeAsData(payload);

  if (typeof payload !== "string") throw new Error(`malformed ${tag} tag`);

  if (tag === "bigint") return BigInt(payload);

  if (tag === "date") {
    const date = new Date(payload);
    if (Number.isNaN(date.getTime())) throw new Error("malformed date tag");
    return date;
  }

  throw new Error(`unknown cache tag ${tag}`);
}

function isEnvelope(value: unknown): value is CacheEnvelope {
  if (!isPlainRecord(value) || !Object.hasOwn(value, "data")) return false;
  const { s, tv, fetchedAt } = value;
  return (
    typeof s === "number" &&
    typeof fetchedAt === "number" &&
    Number.isFinite(fetchedAt) &&
    fetchedAt > 0 &&
    (tv === null || typeof tv === "number")
  );
}

function rejectPayload(spec: CacheSpec<unknown>, key: string, reason: string): null {
  logger.warn(
    { event: "cache.decode_reject", family: spec.family, keyPrefix: key, reason },
    "Rejected Redis payload",
  );
  return null;
}

type CacheHit<T> = { value: T; fetchedAt: number };

/** A decoded payload that satisfies its family, or null when the entry was rejected. */
type Accepted<T> = { value: T } | null;

/**
 * Validates a stored envelope against its family spec and the tenant version it must belong to.
 * A rejected payload reads as a cache miss.
 *
 * The version check is what makes a bump work across processes: the entry says which tenant version
 * it was fetched under, and the reader compares that against the counter it just read, so an entry
 * a bump retired is never served however the key was named.
 */
function readEnvelope<T>(
  raw: unknown,
  spec: CacheSpec<T>,
  key: string,
  tenantVersion: number | null,
): CacheHit<T> | null {
  if (!isEnvelope(raw)) return rejectPayload(spec, key, "envelope");
  if (raw.s !== spec.shapeVersion) return rejectPayload(spec, key, "shape");
  if (raw.tv !== tenantVersion) return rejectPayload(spec, key, "tenant");

  const decoded = decodeStored(raw.data);
  if (decoded === null) return rejectPayload(spec, key, "decode");

  const accepted = readTyped(decoded.value, spec, key);
  return accepted ? { value: accepted.value, fetchedAt: raw.fetchedAt } : null;
}

/** Reverses the codec, or returns null when the stored payload cannot be reversed. */
function decodeStored(stored: unknown): { value: unknown } | null {
  try {
    return { value: decodeCacheValue(stored) };
  } catch {
    return null;
  }
}

/** Runs a value through the family validator. A rejected value is reported and reads as nothing. */
function readTyped<T>(value: unknown, spec: CacheSpec<T>, key: string): Accepted<T> {
  const parsed = spec.schema.safeParse(value);
  return parsed.success ? { value: parsed.data } : rejectPayload(spec, key, "schema");
}

/** Decodes a payload the current process just wrote, so it needs no envelope check. */
function readFreshValue<T>(encoded: unknown, spec: CacheSpec<T>, key: string): Accepted<T> {
  const decoded = decodeStored(encoded);
  if (decoded === null) return rejectPayload(spec, key, "decode");
  return readTyped(decoded.value, spec, key);
}

async function writeEnvelope(
  physicalKey: string,
  spec: CacheSpec<unknown>,
  value: unknown,
  tenantVersion: number | null,
  ttlSeconds: number,
): Promise<unknown | null> {
  // A payload that fails its family schema is never stored: the entry would be rejected on every
  // read, so caching it would only spread the bad shape.
  const checked = spec.schema.safeParse(value);
  if (!checked.success) {
    logger.warn(
      {
        event: "cache.encode_skip",
        family: spec.family,
        keyPrefix: physicalKey,
        reason: "schema",
        err: checked.error,
      },
      "Skipped Redis write for a payload outside its family schema",
    );
    return null;
  }

  let encoded: unknown;
  try {
    encoded = encodeCacheValue(checked.data);
  } catch (err) {
    logger.warn(
      {
        event: "cache.encode_skip",
        family: spec.family,
        keyPrefix: physicalKey,
        reason: "uncacheable",
        err,
      },
      "Skipped Redis write for an uncacheable payload",
    );
    return null;
  }

  const envelope: CacheEnvelope = {
    s: spec.shapeVersion,
    tv: tenantVersion,
    data: encoded,
    fetchedAt: Date.now(),
  };

  try {
    await redis.set(physicalKey, envelope, { ex: ttlSeconds });
  } catch (err) {
    logger.warn(
      { namespace: getCacheNamespace(physicalKey), keyPrefix: physicalKey, err },
      "Redis Cache SET Error",
    );
    return null;
  }
  return encoded;
}

/**
 * Extracts the root prefix namespace from a cache key for error logging.
 *
 * @param cacheKey - Colon-delimited cache key (e.g. `c2:org_1:signals:feed`).
 * @returns First segment before colon or "unknown".
 */
function getCacheNamespace(cacheKey: string): string {
  return cacheKey.split(":")[0] ?? "unknown";
}

/**
 * Retrieves a cached value and validates it against its family spec.
 *
 * Only non-tenant keys belong here: the entry must carry no tenant version. Returns null on a miss,
 * a rejected payload, or a Redis failure, so every caller can fall back to the source of truth.
 */
export async function getCachedData<T>(key: string, spec: CacheSpec<T>): Promise<T | null> {
  if (!isRedisConfigured) return null;
  try {
    const data = await redis.get(key);
    if (data === null || data === undefined) return null;
    return readEnvelope<T>(data, spec, key, null)?.value ?? null;
  } catch (err) {
    logger.warn(
      { namespace: getCacheNamespace(key), keyPrefix: key, err },
      "Redis Cache GET Error",
    );
    return null;
  }
}

/**
 * Stores a non-tenant value under its family spec with a hard expiration.
 * An uncacheable payload is skipped and reported, never written corrupted.
 */
export async function setCachedData<T>(
  key: string,
  data: T,
  spec: CacheSpec<T>,
  ttlSeconds: number = 86400,
): Promise<void> {
  if (!isRedisConfigured) return;
  await writeEnvelope(key, spec, data, null, ttlSeconds);
}

/**
 * Deletes all Redis keys matching a prefix pattern using SCAN to avoid blocking the server.
 *
 * O(keyspace) and therefore unsuitable for tenant caches: use `bumpTenantCacheVersion` for those.
 * shortcut: kept for the auth namespaces, whose keys are not tenant-versioned; move those to
 * versioned keys too if global auth purges ever show up in latency profiles.
 *
 * @param prefix - Key prefix to match and delete.
 */
export async function invalidateCacheGroup(prefix: string): Promise<void> {
  if (!isRedisConfigured) return;
  try {
    // Exact keys (e.g. hashed session or org list keys) are deleted directly with DEL
    // instead of scanning the entire keyspace with SCAN.
    if (!prefix.endsWith(":") && !prefix.includes("*") && /:[0-9a-f]{64}$/.test(prefix)) {
      await redis.del(prefix);
      return;
    }

    let cursor = 0;
    const keysToDelete: string[] = [];

    do {
      const [newCursor, keys] = await redis.scan(cursor, { match: `${prefix}*`, count: 1000 });
      cursor = typeof newCursor === "string" ? parseInt(newCursor, 10) : newCursor;
      if (keys && keys.length > 0) keysToDelete.push(...keys);
    } while (cursor !== 0);

    if (keysToDelete.length > 0) await redis.del(...keysToDelete);
  } catch (err) {
    logger.warn(
      { namespace: getCacheNamespace(prefix), keyPrefix: prefix, err },
      "Redis Cache INVALIDATE Error",
    );
  }
}

const TENANT_VERSION_PREFIX = "v:tenant:";

/** Versions of headroom a re-seed keeps over the counter it replaces. */
const COUNTER_SEED_HEADROOM = 1_000_000;

/** One Redis key per tenant counts the invalidations it has had. */
function tenantVersionKey(organizationId: string): string {
  return `${TENANT_VERSION_PREFIX}${organizationId}`;
}

/**
 * Redis stores the number of bumps a tenant has had; the version stamped into every entry is one
 * ahead, so a tenant that never invalidated needs no counter key at all to read as version 1.
 */
function toVersion(bumps: number): number {
  return bumps + 1;
}

function asBumps(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const bumps = Number(raw);
  return Number.isInteger(bumps) && bumps >= 0 ? bumps : null;
}

/**
 * Creates the counter for a tenant whose key is absent.
 *
 * Absent means either "never invalidated" or "the counter was lost after some bumps". The seed
 * leaves a million versions of headroom per second of real time, and a bump is a user mutation that
 * cannot possibly run a million times in a second, so a re-seed can never land on a version the
 * lost counter already handed out. Entries stamped with that version then read as older than the
 * tenant's current one, instead of being served as the namespace a bump had retired.
 */
async function initTenantVersion(organizationId: string): Promise<number> {
  const seeded = Math.floor(Date.now() / 1000) * COUNTER_SEED_HEADROOM;
  const created = await redis.set(tenantVersionKey(organizationId), seeded, { nx: true });
  if (created !== null) return toVersion(seeded);
  // Another process seeded first; its value is the one every entry must be stamped with.
  return toVersion(asBumps(await redis.get(tenantVersionKey(organizationId))) ?? seeded);
}

/** Reads a tenant's cache version, creating the counter when it is missing. Throws on Redis failure. */
async function readTenantVersion(organizationId: string): Promise<number> {
  const stored = asBumps(await redis.get(tenantVersionKey(organizationId)));
  return stored === null ? await initTenantVersion(organizationId) : toVersion(stored);
}

/**
 * Reads the active cache version for a tenant.
 *
 * @param organizationId - Tenant identifier.
 * @returns The version number, or null when Redis could not answer.
 */
export async function getTenantCacheVersion(organizationId: string): Promise<number | null> {
  if (!isRedisConfigured) return 1;
  try {
    return await readTenantVersion(organizationId);
  } catch (err) {
    logger.warn(
      { namespace: "tenant-version", keyPrefix: tenantVersionKey(organizationId), err },
      "Redis TENANT VERSION GET Error",
    );
    return null;
  }
}

const BUMP_ATTEMPTS = 3;

/**
 * Retires every cached read for a tenant with one `INCR`, invalidating in O(1) with no `SCAN` and no
 * bulk `DEL`: each entry carries the version it was written under, so the next read in any process
 * compares it against the counter and misses.
 *
 * A bump that never lands leaves a tenant serving data it has already changed, so the `INCR` is
 * retried and every failed attempt is reported as `cache.bump_failed`.
 *
 * @param organizationId - Tenant identifier.
 * @returns The new version, or null when no attempt reached Redis.
 */
export async function bumpTenantCacheVersion(organizationId: string): Promise<number | null> {
  if (!isRedisConfigured) return 1;

  for (let attempt = 1; attempt <= BUMP_ATTEMPTS; attempt += 1) {
    let bumps: number;
    try {
      bumps = Number(await redis.incr(tenantVersionKey(organizationId)));
    } catch (err) {
      logger.warn(
        {
          event: "cache.bump_failed",
          organizationId,
          namespace: "tenant-version",
          keyPrefix: tenantVersionKey(organizationId),
          attempt,
          err,
        },
        "Redis TENANT VERSION INCR Error",
      );
      continue;
    }

    if (Number.isFinite(bumps) && bumps >= 1) return toVersion(bumps);

    logger.warn(
      {
        event: "cache.bump_failed",
        organizationId,
        namespace: "tenant-version",
        keyPrefix: tenantVersionKey(organizationId),
        attempt,
        err: `unexpected counter reply ${String(bumps)}`,
      },
      "Redis TENANT VERSION INCR Error",
    );
  }

  return null;
}

/**
 * In-process registry of in-flight fetches, so concurrent callers for the same key share one
 * execution instead of each issuing their own database query.
 */
const inFlight = new Map<string, Promise<Loaded>>();

/** What one shared fetch leaves behind: the encoded entry, and the value it was encoded from. */
type Loaded = { encoded: unknown; value: unknown };

/**
 * Runs `fetcher` at most once per key, storing the encoded result in Redis.
 *
 * When `useLock` is set (background revalidation), a cross-instance `SET NX` lock is taken first
 * so only one replica refreshes a hot key; the lock is always released in `finally`.
 * The source value travels back too, so a caller whose write failed still has something to return.
 */
function sharedLoad(
  key: string,
  fetcher: () => Promise<unknown>,
  spec: CacheSpec<unknown>,
  tenantVersion: number | null,
  ttlSeconds: number,
  useLock: boolean,
): Promise<Loaded> {
  const existing = inFlight.get(key);
  if (existing) return existing;

  const lockKey = `lock:swr:${key}`;

  const pending = (async (): Promise<Loaded> => {
    if (useLock) {
      const acquired = await redis.set(lockKey, "1", { nx: true, ex: 15 });
      // Upstash returns null when NX cannot take the key; any other reply means we own it.
      if (acquired === null) return { encoded: undefined, value: undefined };
    }

    try {
      const data = await fetcher();
      return {
        encoded: await writeEnvelope(key, spec, data, tenantVersion, ttlSeconds),
        value: data,
      };
    } finally {
      if (useLock) {
        try {
          await redis.del(lockKey);
        } catch {
          // Lock expires on its own TTL if deletion fails.
        }
      }
    }
  })().finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, pending);
  return pending;
}

/**
 * Reads a value written by `primeSWRData` or `getWithSWR` without triggering revalidation.
 *
 * Required for keys that are also served by hand-written HTTP handlers, which cannot run a
 * background refresh but must still see the same envelope as `getWithSWR` consumers.
 *
 * @param key - Cache key holding an SWR envelope.
 * @param spec - The family validator and shape version this key is allowed to carry.
 * @returns The validated payload, or null on miss, rejection, or Redis failure.
 */
export async function getCachedSWRData<T>(key: string, spec: CacheSpec<T>): Promise<T | null> {
  if (!isRedisConfigured) return null;
  try {
    const cached = await redis.get(key);
    if (cached === null || cached === undefined) return null;
    return readEnvelope<T>(cached, spec, key, null)?.value ?? null;
  } catch (err) {
    logger.warn(
      { namespace: getCacheNamespace(key), keyPrefix: key, err },
      "Redis SWR PAYLOAD GET Error",
    );
    return null;
  }
}

/**
 * Writes `data` into Redis in the exact envelope `getWithSWR` expects, so a primed key is served
 * as a fresh hit rather than rejected as a malformed entry.
 *
 * @param key - Logical cache key.
 * @param data - Payload to prime.
 * @param spec - The family validator and shape version written into the envelope.
 * @param ttlSeconds - Hard expiration (default 600s).
 * @param tenantId - Tenant whose version stamps the entry; omitted for non-tenant keys.
 */
export async function primeSWRData<T>(
  key: string,
  data: T,
  spec: CacheSpec<T>,
  ttlSeconds = 600,
  tenantId?: string,
): Promise<void> {
  if (!isRedisConfigured) return;
  const tenantVersion = tenantId ? await getTenantCacheVersion(tenantId) : null;
  // An unstamped entry would be rejected by every reader of a tenant key, so nothing is written
  // when the counter could not be read.
  if (tenantId && tenantVersion === null) return;
  await writeEnvelope(key, spec, data, tenantVersion, ttlSeconds);
}

/**
 * Fetches data implementing the Stale-While-Revalidate pattern.
 *
 * If cached data exists but exceeds staleTimeSeconds:
 * - Instantly returns the stale cached data to avoid latency.
 * - Triggers one coalesced, lock-guarded background refresh for this key.
 *
 * For a tenant key, the counter and the entry are read in one `MGET` and the entry is served only
 * when the version it was stamped with is still current. Nothing is cached about that version
 * between reads, so a bump retired in any process is seen by the next read in every process.
 *
 * A stored payload that fails its schema is treated as a miss: the source is re-read and the entry
 * is overwritten. If data is not cached or Redis is not configured, concurrent callers share a
 * single `fetcher` execution and each receives its own decoded copy.
 *
 * @param key - Logical cache key.
 * @param fetcher - Data loader function invoked on miss or background revalidation.
 * @param options.cache - The family validator and shape version for this key.
 * @param options.staleTimeSeconds - Window before cached data is considered stale (default 30s).
 * @param options.ttlSeconds - Total hard expiration in Redis (default 86400s).
 * @param options.tenantId - Tenant whose cache version the entry must match.
 * @returns Active or stale data value.
 */
export async function getWithSWR<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: {
    cache: CacheSpec<T>;
    staleTimeSeconds?: number;
    ttlSeconds?: number;
    tenantId?: string;
  },
): Promise<T> {
  const { cache: spec } = options;

  if (!isRedisConfigured) {
    return fetcher();
  }

  const staleTimeMs = (options.staleTimeSeconds ?? 30) * 1000;
  const ttlSeconds = options.ttlSeconds ?? 86400;
  let tenantVersion: number | null = null;
  let stored: unknown = null;

  try {
    if (options.tenantId) {
      const [counter, entry] = await redis.mget(tenantVersionKey(options.tenantId), key);
      const bumps = asBumps(counter);
      tenantVersion = bumps === null ? await initTenantVersion(options.tenantId) : toVersion(bumps);
      stored = entry;
    } else {
      stored = await redis.get(key);
    }
  } catch (err) {
    logger.warn({ namespace: getCacheNamespace(key), keyPrefix: key, err }, "Redis SWR GET Error");
    // The tenant version is unknown, so the cache is bypassed rather than trusted.
    return fetcher();
  }

  if (stored !== null && stored !== undefined) {
    const hit = readEnvelope<T>(stored, spec, key, tenantVersion);

    if (hit) {
      if (Date.now() - hit.fetchedAt > staleTimeMs) {
        // Fire-and-forget background refresh. Will not block the current request.
        void Promise.resolve(sharedLoad(key, fetcher, spec, tenantVersion, ttlSeconds, true)).catch(
          (err) => {
            logger.warn(
              { namespace: getCacheNamespace(key), keyPrefix: key, err },
              "Redis SWR Background Fetch Error",
            );
          },
        );
      }

      return hit.value;
    }
  }

  // Cache miss, rejected payload, or unrecoverable Redis error: join or start the shared fetch.
  const loaded = await sharedLoad(key, fetcher, spec, tenantVersion, ttlSeconds, false);

  const decoded =
    loaded.encoded === null || loaded.encoded === undefined
      ? null
      : readFreshValue(loaded.encoded, spec, key);

  // Nothing may have been stored (uncacheable payload, schema rejection, or a failed SET), but the
  // source value is already in hand, so it is read back through the family validator rather than
  // fetched a second time.
  const fresh = decoded ?? readTyped(loaded.value, spec, key);
  if (fresh) return fresh.value;

  // Only reached when the source output does not satisfy its own family schema, which is a bug in
  // the schema or the payload builder. Reported on the way out, one more read, never silently.
  logger.warn(
    { event: "cache.source_rejected", family: spec.family, keyPrefix: key },
    "Source output failed its own family schema",
  );
  return fetcher();
}

/**
 * Reads many cache entries in one round trip: the multi-key counterpart of `getCachedData`.
 *
 * Every hit is decoded and validated against its family spec exactly like the single-key read;
 * misses, rejected payloads, and Redis failures are simply absent from the result, so callers can
 * fall back to the source of truth per key. Contains no key-format knowledge of its own — callers
 * own their namespaces.
 *
 * @param keys - Cache keys to read in one command.
 * @param spec - Family spec every payload must satisfy.
 * @returns Map of key to its decoded value; absent keys are misses.
 */
export async function getManyCachedData<T>(
  keys: readonly string[],
  spec: CacheSpec<T>,
): Promise<Map<string, T>> {
  const hits = new Map<string, T>();
  if (keys.length === 0 || !isRedisConfigured) return hits;
  try {
    const stored = await redis.mget(...keys);
    keys.forEach((key, index) => {
      const entry = stored[index];
      if (entry === null || entry === undefined) return;
      const hit = readEnvelope<T>(entry, spec, key, null);
      if (hit) hits.set(key, hit.value);
    });
  } catch (err) {
    logger.warn({ namespace: getCacheNamespace(keys[0] ?? ""), err }, "Redis Cache MGET Error");
  }
  return hits;
}
