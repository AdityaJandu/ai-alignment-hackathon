import { createHash } from "node:crypto";

/**
 * Canonical session-token normalization for every server-side auth caller.
 *
 * Better Auth signs browser cookies as `<token>.<signature>` but hands API clients a bare
 * `<token>` in the Authorization header. Both forms must resolve to the same Redis session
 * key, so extraction and hashing live here instead of being re-derived per caller.
 */

const SECURE_COOKIE_PATTERN = /(?:^|;\s*)__Secure-better-auth\.session_token=([^;]+)/;
const COOKIE_PATTERN = /(?:^|;\s*)better-auth\.session_token=([^;]+)/;

/**
 * Normalizes Node, Fastify or Next.js header shapes into a WHATWG Headers instance.
 *
 * @param raw - A Headers instance or a plain header dictionary with optional array values.
 * @returns The input unchanged when already a Headers instance, otherwise a new Headers.
 */
export function toHeaders(raw: Headers | Record<string, string | string[] | undefined>): Headers {
  if (typeof Headers !== "undefined" && raw instanceof Headers) return raw;
  const headers = new Headers();
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const entry of value) headers.append(key, entry);
    } else {
      headers.set(key, value);
    }
  }
  return headers;
}

function decodeCookieValue(value: string): string {
  const trimmed = value.trim();
  try {
    return decodeURIComponent(trimmed);
  } catch {
    return trimmed;
  }
}

/**
 * Reads the caller's session token, preferring the `__Secure-` cookie over the plain one and
 * falling back to a Bearer header.
 *
 * @param headers - Request headers carrying a cookie or Authorization header.
 * @returns The decoded token, or undefined when absent or empty.
 */
export function extractSessionToken(headers: Headers): string | undefined {
  const cookie = headers.get("cookie") ?? "";

  const fromCookie = SECURE_COOKIE_PATTERN.exec(cookie)?.[1] ?? COOKIE_PATTERN.exec(cookie)?.[1];
  if (fromCookie) return decodeCookieValue(fromCookie);

  const authorization = headers.get("authorization");
  if (authorization?.startsWith("Bearer ")) {
    const token = authorization.slice(7).trim();
    if (token) return token;
  }

  return undefined;
}

/**
 * Hashes a session token with SHA-256 so plaintext credentials never appear in Redis key
 * names or cache logs.
 */
export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Expands tokens into every hash a session may be cached under: a signed cookie value and its
 * unsigned `<token>` prefix both key the same database session.
 *
 * @param tokens - Token strings or undefined values, e.g. cookie and session tokens.
 * @returns Unique SHA-256 hex digests, order-preserving.
 */
export function sessionTokenHashes(tokens: Iterable<string | undefined>): string[] {
  const variants = new Set<string>();

  for (const token of tokens) {
    const trimmed = token?.trim();
    if (!trimmed) continue;
    variants.add(trimmed);

    const unsigned = trimmed.split(".")[0];
    if (unsigned) variants.add(unsigned);
  }

  return [...variants].map(hashSessionToken);
}
