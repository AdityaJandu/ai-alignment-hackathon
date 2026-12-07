"use client";

/**
 * Client-side Better Auth gateway for apps/web.
 * `authClient` talks to the cookie-backed `/api/auth` handler; session reads go through
 * the hydrated `auth.viewer` query so the client never refetches identity separately.
 */
import { authClient, signIn, signUp } from "@persona-os/auth/client";
import { runSignOut } from "./sign-out";
import {
  getQueryClient,
  type RouterOutputs,
  trpc,
  useQueryClient,
  useSuspenseQuery,
} from "./trpc-client";

export type Viewer = RouterOutputs["auth"]["viewer"];

/**
 * Reactive session hook reading the hydrated `auth.viewer` query.
 */
export function useSession(): Viewer {
  return useSuspenseQuery(trpc.auth.viewer.queryOptions()).data;
}

/**
 * Imperative hook returning a function that fetches the latest viewer session.
 */
export function useGetSession(): () => Promise<Viewer> {
  const queryClient = useQueryClient();
  return () => queryClient.query(trpc.auth.viewer.queryOptions());
}

/**
 * Complete web logout: revokes the cookie session, then cancels in-flight queries and
 * clears the cache so the next tenant never reads the previous one's data.
 */
export async function signOut(): Promise<void> {
  await runSignOut({
    revokeSession: () => authClient.signOut(),
    purgeCaches: () => {
      const queryClient = getQueryClient();
      // Aborts in-flight requests synchronously and swallows its own rejection, so nothing to await.
      queryClient.cancelQueries();
      queryClient.clear();
    },
  });
}

export { authClient, signIn, signUp };
