/**
 * Pure submit flows for the web auth screens.
 *
 * Owns the authenticate -> purge cached tenant data -> resolve viewer -> route sequence so
 * the forms stay thin and the ordering is testable without React, Next.js or Better Auth.
 * Caches are cancelled and cleared (not merely invalidated) before any routing decision, so
 * the previous tenant's queries can never render after sign-in.
 */
import {
  type AppRoute,
  ROUTES,
  resolveInitialRoute,
  type SessionGuardInput,
} from "@/lib/route-guards";
import type { QueryClient } from "@/lib/trpc-client";

interface AuthCallResult {
  data: { token?: string | null } | null;
  error: { message?: string } | null;
}

export interface AuthCredentialsDeps {
  /** `authClient.signIn.email` / `authClient.signUp.email`; returns `{ data, error }`. */
  submit: (input: { email: string; password: string }) => Promise<AuthCallResult>;
  /** Web keeps its session in a cookie, so there is no bearer to persist. */
  setSessionToken?: (token: string | null) => Promise<void>;
  queryClient: Pick<QueryClient, "cancelQueries" | "clear">;
}

export interface AuthSubmitDeps extends AuthCredentialsDeps {
  /** Resolves the post-auth viewer so routing can branch on the active organization. */
  getSession: () => Promise<SessionGuardInput>;
}

export type AuthSubmitOutcome = { ok: true; route: AppRoute } | { ok: false; error: string };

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

    if (data?.token && deps.setSessionToken) {
      await deps.setSessionToken(data.token);
    }

    await deps.queryClient.cancelQueries();
    deps.queryClient.clear();
    return { ok: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Network error" };
  }
}

/**
 * Sign-in flow: routes to the feed when the viewer has an active organization and to
 * workspace onboarding otherwise.
 */
export async function runSignIn(
  input: { email: string; password: string },
  deps: AuthSubmitDeps,
): Promise<AuthSubmitOutcome> {
  const submitted = await persistSession(
    input,
    deps,
    "Authentication failed. Check your credentials.",
  );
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
 * Sign-up flow: a brand-new account lands on the home screen.
 */
export async function runSignUp(
  input: { email: string; password: string },
  deps: AuthCredentialsDeps,
): Promise<AuthSubmitOutcome> {
  const submitted = await persistSession(
    input,
    deps,
    "Could not create account. Please try again.",
  );
  if ("error" in submitted) {
    return { ok: false, error: submitted.error };
  }
  return { ok: true, route: ROUTES.home };
}
