import { db } from "@persona-os/db";
import * as schema from "@persona-os/db/schema";
import { invalidateCacheGroup, isRedisConfigured } from "@persona-os/platform";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import { LEGACY_SESSION_KEY_PREFIX, sessionCacheKey } from "./session";
import { extractSessionToken, hashSessionToken, toHeaders } from "./session-token";

// Enforce strict configuration and origin rules in production
const isProd = process.env.NODE_ENV === "production";

/**
 * Discriminated union representing validated authentication environment configuration.
 * Guarantees at the type level that `secret` is a non-empty `string` when `isProd` is `true`.
 */
type ResolvedAuthEnv =
  | { isProd: true; secret: string; baseURL: string }
  | { isProd: false; secret: string | undefined; baseURL: string };

/**
 * Validates and resolves required authentication environment variables at startup.
 * Throws immediately in production if BETTER_AUTH_SECRET or the active runtime's
 * base URL is missing so the service cannot boot with silent localhost fallbacks.
 */
function resolveAuthEnv(): ResolvedAuthEnv {
  const secret = process.env.BETTER_AUTH_SECRET?.trim();
  const isNextRuntime = Boolean(process.env.NEXT_RUNTIME);
  const configuredBaseURL = isNextRuntime
    ? process.env.NEXT_PUBLIC_APP_URL?.trim()
    : process.env.BETTER_AUTH_URL?.trim();

  if (isProd) {
    if (!secret) {
      throw new Error(
        "[auth] Missing required environment variable: BETTER_AUTH_SECRET must be set in production.",
      );
    }
    if (secret.length < 32) {
      throw new Error("[auth] BETTER_AUTH_SECRET must be at least 32 characters in production.");
    }
    if (!configuredBaseURL) {
      const requiredVar = isNextRuntime ? "NEXT_PUBLIC_APP_URL" : "BETTER_AUTH_URL";
      throw new Error(
        `[auth] Missing required environment variable: ${requiredVar} must be set in production.`,
      );
    }
    return { isProd: true, secret, baseURL: configuredBaseURL };
  }

  // Allow local development fallbacks only outside production
  return {
    isProd: false,
    secret,
    baseURL:
      configuredBaseURL ?? (isNextRuntime ? "http://localhost:3000" : "http://localhost:4000"),
  };
}

// Keep `env` as a single object so the ResolvedAuthEnv discriminated union stays intact
const env = resolveAuthEnv();

// Expand the full RFC 1918 172.16.0.0/12 private subnet (172.16.*.* to 172.31.*.*) for glob matching
const RFC1918_172_ORIGINS = Array.from(
  { length: 16 },
  (_, index) => `http://172.${16 + index}.*.*:*`,
);

// Localhost and RFC 1918 LAN origins are available in development.
const DEV_ORIGINS = [
  "http://localhost:*",
  "http://127.0.0.1:*",
  "http://192.168.*.*:*",
  "http://10.*.*.*:*",
  ...RFC1918_172_ORIGINS,
];

// Parse comma-separated additional origins from environment configuration
const envOrigins = process.env.TRUSTED_ORIGINS
  ? process.env.TRUSTED_ORIGINS.split(",")
      .map((o: string) => o.trim())
      .filter(Boolean)
  : [];

/**
 * Exact-match origin check sharing the policy Better Auth's `trustedOrigins` encodes as globs:
 * configured origins always pass, while localhost and LAN are allowed outside production.
 * The Fastify CORS layer uses it so credentialed cross-origin access is never reflected to an
 * arbitrary website. Keep both lists aligned when one changes.
 */
export function isTrustedRequestOrigin(origin: string): boolean {
  if (envOrigins.includes(origin)) return true;
  if (env.isProd) return false;
  return (
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
    /^http:\/\/10(\.\d{1,3}){2}\.\d{1,3}(:\d+)?$/.test(origin) ||
    /^http:\/\/192\.168(\.\d{1,3}){2}(:\d+)?$/.test(origin) ||
    /^http:\/\/172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}(:\d+)?$/.test(origin)
  );
}

/**
 * Core Better Auth instance configured with the PostgreSQL Drizzle adapter
 * and Bearer token authentication.
 */
const baseAuth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
    transaction: true,
  }),
  secret: env.secret,
  baseURL: env.baseURL,
  trustedOrigins: [...(env.isProd ? [] : DEV_ORIGINS), ...envOrigins],
  emailAndPassword: {
    enabled: true,
  },
  plugins: [bearer()],
});

/**
 * Extracts and normalizes the caller's session token from the HTTP request and hashes it,
 * using the canonical `__Secure-` cookie priority shared by every server-side auth caller.
 */
function getSessionTokenHash(request: Request): string | undefined {
  const token = extractSessionToken(toHeaders(request.headers));
  return token ? hashSessionToken(token) : undefined;
}

/**
 * Clears cached session records in Redis without throwing on failure.
 * If tokenHash is provided, purges only that session's key; otherwise purges all sessions.
 */
export async function invalidateSessionCache(tokenHash?: string): Promise<void> {
  if (!isRedisConfigured) return;
  try {
    // The bare prefix covers both namespaces; a single hash does not.
    await invalidateCacheGroup(tokenHash ? sessionCacheKey(tokenHash) : "auth:session:");
    if (tokenHash) await invalidateCacheGroup(`${LEGACY_SESSION_KEY_PREFIX}${tokenHash}`);
  } catch (err) {
    console.warn("[auth] Failed to invalidate session cache group:", err);
  }
}

const originalHandler = baseAuth.handler.bind(baseAuth);

/**
 * Wrapped HTTP handler that invalidates session cache on sign-out or session writes.
 * All Redis operations fail open so cache outages never break authentication requests.
 */
const cachedHandler = async (request: Request): Promise<Response> => {
  const url = new URL(request.url);

  const isMutationMethod =
    request.method !== "GET" && request.method !== "HEAD" && request.method !== "OPTIONS";

  // Scoped invalidation applies only to single-session sign-out
  const isSignOut = isMutationMethod && url.pathname.endsWith("/sign-out");

  // Credential and account writes can invalidate every token this principal holds, so every cached session is purged.
  const isSessionPurgeWrite =
    isMutationMethod &&
    (url.pathname.endsWith("/sign-up") ||
      url.pathname.endsWith("/change-password") ||
      url.pathname.endsWith("/reset-password") ||
      url.pathname.endsWith("/delete-user") ||
      url.pathname.endsWith("/update-user") ||
      url.pathname.includes("/revoke-sessions"));

  const tokenHash = getSessionTokenHash(request);
  const response = await originalHandler(request);

  if (response.ok && isRedisConfigured) {
    if (isSignOut && tokenHash) {
      try {
        await invalidateCacheGroup(sessionCacheKey(tokenHash));
        await invalidateCacheGroup(`${LEGACY_SESSION_KEY_PREFIX}${tokenHash}`);
      } catch (err) {
        console.warn("[auth] Failed to invalidate scoped cache on sign-out:", err);
      }
    } else if (isSessionPurgeWrite) {
      await invalidateSessionCache();
    }
  }

  return response;
};

/**
 * Proxies `baseAuth` to intercept `auth.handler` with Redis caching while
 * preserving direct property and method access (such as `auth.api` and `$Infer`).
 */
export const auth = new Proxy(baseAuth, {
  get(target, prop, receiver) {
    if (prop === "handler") {
      return cachedHandler;
    }
    return Reflect.get(target, prop, receiver);
  },
});

export type Auth = typeof auth;
// Re-exported so downstream packages can type-narrow Better Auth refusals without depending on
// better-auth itself (pnpm strict node_modules hides it outside @persona-os/auth).
export { APIError } from "better-auth/api";
export { toNextJsHandler } from "better-auth/next-js";
export { toNodeHandler } from "better-auth/node";
export * from "./session";
export * from "./session-token";
