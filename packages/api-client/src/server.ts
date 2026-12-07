import {
  type AppRouter,
  appRouter,
  type CreateTRPCContextOptions,
  createCallerFactory,
  createTRPCContext,
  type SessionWithUser,
} from "@persona-os/api";
import {
  defaultShouldDehydrateQuery,
  QueryClient,
  type QueryClientConfig,
} from "@tanstack/react-query";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { cache } from "react";

/**
 * Shared by `getServerQueryClient` and the SSR pages' `dehydrate(queryClient)` calls.
 *
 * Pending queries must be dehydrated because Server Components fire prefetches without awaiting
 * them. TanStack's default serializes only settled queries, so an in-flight prefetch would be
 * silently dropped and re-fetched in the browser.
 */
export const serverQueryClientOptions: QueryClientConfig = {
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000,
    },
    dehydrate: {
      shouldDehydrateQuery: (query) =>
        defaultShouldDehydrateQuery(query) || query.state.status === "pending",
    },
  },
};

/**
 * Request-scoped QueryClient cached per SSR request lifecycle.
 */
export const getServerQueryClient = cache(
  (): QueryClient => new QueryClient(serverQueryClientOptions),
);

const createCaller = createCallerFactory(appRouter);

export type ServerCallerContextOptions = Omit<CreateTRPCContextOptions, "headers" | "auth">;

/**
 * In-process tRPC options proxy for SSR prefetching (e.g. Next.js Server Components).
 * Direct execution against appRouter with zero HTTP network overhead.
 */
export function createServerTrpc(
  headers?: Headers | Record<string, string | string[] | undefined>,
  auth?: SessionWithUser | null,
  options?: ServerCallerContextOptions,
) {
  return createTRPCOptionsProxy<AppRouter>({
    router: appRouter,
    ctx: async () =>
      createTRPCContext({
        ...options,
        ...(headers !== undefined ? { headers } : {}),
        ...(auth !== undefined ? { auth } : {}),
      }),
    queryClient: getServerQueryClient,
  });
}

/**
 * Direct server-side caller for Server Actions, route handlers, and SSR.
 */
export async function createServerCaller(
  headers?: Headers | Record<string, string | string[] | undefined>,
  auth?: SessionWithUser | null,
  options?: ServerCallerContextOptions,
) {
  const ctx = await createTRPCContext({
    ...options,
    ...(headers !== undefined ? { headers } : {}),
    ...(auth !== undefined ? { auth } : {}),
  });
  return createCaller(ctx);
}
