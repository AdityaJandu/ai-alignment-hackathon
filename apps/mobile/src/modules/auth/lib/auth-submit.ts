/**
 * Pure submit flows for the mobile auth screens.
 *
 * Owns the token -> invalidation -> session -> route sequence so the sign-in and
 * sign-up screens stay thin, and the ordering (bearer persisted and caches purged
 * before any routing decision) is testable without React or Expo Router.
 */

import { ROUTES, resolveInitialRoute, type SessionGuardInput } from "@/lib/route-guards";
import type { QueryClient } from "@/lib/trpc-client";

export type AuthRoute = ReturnType<typeof resolveInitialRoute>;

/** Minimal Better Auth response shape the flows read. */
interface AuthCallResult {
  data: { token?: string | null } | null;
  error: { message?: string } | null;
}

export interface AuthCredentialsDeps {
  /** `authClient.signIn.email` / `authClient.signUp.email`; returns `{ data, error }`. */
  submit: (input: { email: string; password: string }) => Promise<AuthCallResult>;
  /** Persists the bearer token in secure device storage. */
  setSessionToken: (token: string | null) => Promise<void>;
  queryClient: Pick<QueryClient, "cancelQueries" | "clear">;
}

export interface AuthSubmitDeps extends AuthCredentialsDeps {
  /** Resolves the post-auth viewer so routing can branch on the active organization. */
  getSession: () => Promise<SessionGuardInput>;
}

export type AuthSubmitOutcome = { ok: true; route: AuthRoute } | { ok: false; error: string };

/**
 * Submits credentials, persists the returned bearer, and purges query caches.
 * Returns the fallback message when the server rejects the call.
 */
async function persistSession(
  input: { email: string; password: string },
  deps: AuthCredentialsDeps,
  fallbackError: string,
): Promise<{ ok: true } | { error: string }> {
  try {
    // Only the email is normalised: a pasted password must reach the server untouched.
    const { data, error } = await deps.submit({
      email: input.email.trim(),
      password: input.password,
    });
    if (error) {
      return { error: error.message ?? fallbackError };
    }

    if (data?.token) {
      await deps.setSessionToken(data.token);
    }

    // Purge cached query results to avoid cross-tenant data leakage
    await deps.queryClient.cancelQueries();
    deps.queryClient.clear();
    return { ok: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Network error" };
  }
}

/**
 * Sign-in flow: routes with the same landing table the cold start uses, so an active
 * organization opens the company feed and none opens the market feed.
 */
export async function runSignIn(
  input: { email: string; password: string },
  deps: AuthSubmitDeps,
): Promise<AuthSubmitOutcome> {
  const submitted = await persistSession(input, deps, "Authentication failed");
  if ("error" in submitted) {
    return { ok: false, error: submitted.error };
  }

  try {
    const session = await deps.getSession();
    return {
      ok: true,
      route: resolveInitialRoute(session),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
}

/**
 * Sign-up flow: a brand-new account has no workspace yet, so it lands on the market feed,
 * which needs none; workspace setup is offered from there and stays reachable at its own path.
 */
export async function runSignUp(
  input: { email: string; password: string },
  deps: AuthCredentialsDeps,
): Promise<AuthSubmitOutcome> {
  const submitted = await persistSession(input, deps, "Could not create account");
  if ("error" in submitted) {
    return { ok: false, error: submitted.error };
  }
  return { ok: true, route: ROUTES.home };
}
