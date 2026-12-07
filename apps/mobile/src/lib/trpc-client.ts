import { QueryErrorResetBoundary } from "@tanstack/react-query";
import {
  ApiProvider,
  dehydrate,
  getQueryClient,
  HydrationBoundary,
  setAuthTokenGetter,
  trpc,
  trpcClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@vantage/api-client";
import { getSessionToken } from "./token-storage";

/**
 * Mobile tRPC v11 and TanStack Query v5 gateway (`@/lib/trpc-client`).
 * Mirrors `apps/web/src/lib/trpc-client.ts` and binds the SecureStore bearer token, so
 * every request carries the session without each caller wiring getters itself.
 */
setAuthTokenGetter(getSessionToken);

export type { QueryClient, RouterInputs, RouterOutputs } from "@vantage/api-client";

export {
  ApiProvider,
  dehydrate,
  getQueryClient,
  HydrationBoundary,
  QueryErrorResetBoundary,
  setAuthTokenGetter,
  trpc,
  trpcClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
};
