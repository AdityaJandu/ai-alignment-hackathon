import { type CacheSpec, cacheSpecFor, getCachedData, setCachedData } from "@persona-os/platform";
import { z } from "zod";
import { auth, invalidateSessionCache } from "./index";
import { extractSessionToken, hashSessionToken, toHeaders } from "./session-token";

export type SessionWithUser = NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>;
export type Session = Awaited<ReturnType<typeof auth.api.getSession>>;

export type ResolvedSession = SessionWithUser;

/**
 * Cached session shape. Loose objects keep fields this schema does not name,
 * so a Better Auth addition survives the cache instead of being stripped out of it.
 */
const sessionCacheSchema = z.looseObject({
  user: z.looseObject({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    emailVerified: z.boolean(),
    image: z.string().nullable().optional(),
    createdAt: z.date(),
    updatedAt: z.date(),
  }),
  session: z.looseObject({
    id: z.string(),
    userId: z.string(),
    token: z.string(),
    createdAt: z.date(),
    updatedAt: z.date(),
    expiresAt: z.date(),
    ipAddress: z.string().nullable().optional(),
    userAgent: z.string().nullable().optional(),
  }),
});

/** Shape 1 is the first tagged-codec write; bump it when a cached field changes meaning. */
export const sessionCacheSpec: CacheSpec<ResolvedSession> = cacheSpecFor<ResolvedSession>(
  "session",
  1,
  sessionCacheSchema,
);

/** v2 keys keep an old replica's entries unreadable to this code, and the reverse, mid-rollout. */
export function sessionCacheKey(tokenHash: string): string {
  return `auth:session:v2:${tokenHash}`;
}

/** Pre-v2 session prefix, still cleared on sign-out until no old replica is writing them. */
export const LEGACY_SESSION_KEY_PREFIX = "auth:session:";

/** Cache TTL. */
export const SESSION_CACHE_TTL_SECONDS = 180;

/**
 * The cached session for one hashed token, or null on a miss, a rejected payload, or a Redis outage.
 */
export async function readSession(tokenHash: string): Promise<ResolvedSession | null> {
  return getCachedData(sessionCacheKey(tokenHash), sessionCacheSpec);
}

/** Stores a session in Redis cache. */
export async function writeSession(tokenHash: string, session: ResolvedSession): Promise<void> {
  await setCachedData(
    sessionCacheKey(tokenHash),
    session,
    sessionCacheSpec,
    SESSION_CACHE_TTL_SECONDS,
  );
}

async function readBetterAuthSession(headers: Headers): Promise<SessionWithUser | null> {
  try {
    return await auth.api.getSession({ headers });
  } catch (err) {
    console.warn("[auth] Failed to retrieve session from Better Auth API:", err);
    return null;
  }
}

/**
 * Universal server-side session resolver for all platforms (Node, Next.js, Fastify).
 *
 * Checks Redis cache first (180s TTL) when a session token is present to avoid database
 * roundtrips. A cached payload that fails `sessionCacheSchema` is discarded and re-read from Better Auth.
 *
 * @param headers - Request headers carrying cookies or Authorization header.
 * @returns Active session, or null if unauthenticated.
 */
export async function getSession(
  headers: Headers | Record<string, string | string[] | undefined>,
): Promise<ResolvedSession | null> {
  const headerObj = toHeaders(headers);
  const sessionToken = extractSessionToken(headerObj);
  const tokenHash = sessionToken ? hashSessionToken(sessionToken) : undefined;

  const cached = tokenHash ? await readSession(tokenHash) : null;
  if (cached) {
    if (cached.session.expiresAt.getTime() > Date.now()) return cached;
    await invalidateSessionCache(tokenHash);
  }

  const fetched = await readBetterAuthSession(headerObj);
  if (!fetched) return null;

  if (tokenHash) await writeSession(tokenHash, fetched);

  return fetched;
}
