import { auth } from "./index";
import { toHeaders } from "./session-token";

export type SessionWithUser = NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>;
export type Session = Awaited<ReturnType<typeof auth.api.getSession>>;
export type ResolvedSession = SessionWithUser;

export function sessionCacheKey(tokenHash: string): string {
  return `auth:session:v2:${tokenHash}`;
}

export const LEGACY_SESSION_KEY_PREFIX = "auth:session:";

/** Verify session expiry, signature and revocation with Better Auth on every request. */
export async function getSession(
  headers: Headers | Record<string, string | string[] | undefined>,
): Promise<ResolvedSession | null> {
  try {
    return await auth.api.getSession({ headers: toHeaders(headers) });
  } catch {
    console.warn("[auth] Session verification unavailable.");
    return null;
  }
}

/** Keep the session credential inside the server-side identity boundary. */
export function publicSession<T extends { token: string }>({
  token: _token,
  ...session
}: T): Omit<T, "token"> {
  return session;
}
