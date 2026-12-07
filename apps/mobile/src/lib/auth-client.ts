import { authClient, setAuthTokenGetter, signIn, signUp } from "@vantage/auth/client";
import { runSignOut } from "./sign-out";
import { getSessionToken, setSessionToken } from "./token-storage";
import type { RouterOutputs } from "./trpc-client";
import { getQueryClient, trpc, useSuspenseQuery } from "./trpc-client";

/**
 * Mobile Better Auth and session gateway (`@/lib/auth-client`).
 * Mirrors `apps/web/src/lib/auth-client.ts`; identity is read from the `auth.viewer`
 * query instead of a second auth round-trip.
 */
setAuthTokenGetter(getSessionToken);

export type Viewer = RouterOutputs["auth"]["viewer"];

const viewerQueryOpts = {
  ...trpc.auth.viewer.queryOptions(),
  staleTime: 3 * 60 * 1000,
};

/**
 * Resolves the current viewer session through TanStack Query, deduplicating concurrent callers.
 */
export async function getSession(): Promise<Viewer> {
  return getQueryClient().query(viewerQueryOpts);
}

/**
 * Reactive session hook for mobile components and route layouts.
 */
export function useSession(): Viewer {
  return useSuspenseQuery(viewerQueryOpts).data;
}

/**
 * Complete mobile logout: revokes the server session, purges the SecureStore token and
 * clears query caches. Delegates the ordering to `runSignOut` so cache purging survives a
 * failed server revocation.
 */
export async function signOut(): Promise<void> {
  await runSignOut({
    revokeSession: () => authClient.signOut(),
    clearToken: () => setSessionToken(null),
    purgeCaches: () => {
      const queryClient = getQueryClient();
      // Aborts in-flight requests synchronously and swallows its own rejection, so nothing to await.
      queryClient.cancelQueries();
      queryClient.clear();
    },
  });
}

export { authClient, getSessionToken, setAuthTokenGetter, setSessionToken, signIn, signUp };
