"use client";

import type { AppRouter } from "@persona-os/api";
import {
  type DehydratedState,
  dehydrate,
  HydrationBoundary,
  QueryClient,
  QueryClientProvider,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink, splitLink } from "@trpc/client";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { type ReactNode, useState } from "react";
import superjson from "superjson";

/**
 * Resolves the API URL from the internal or public configuration, with a
 * same-origin browser fallback and a localhost server fallback.
 */
export function getApiBaseUrl(): string {
  if (process.env.INTERNAL_API_URL) {
    return process.env.INTERNAL_API_URL;
  }
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL;
  }
  if (typeof window !== "undefined") {
    return "";
  }
  return "http://localhost:4000";
}

/**
 * tRPC carries the HTTP status on `error.data.httpStatus` while TanStack types a retry error as a
 * plain `Error`. Each hop is checked rather than asserted, so a bare Error yields `undefined`.
 */
function readHttpStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }
  const data: unknown = "data" in error ? error.data : undefined;
  if (typeof data !== "object" || data === null) {
    return undefined;
  }
  const status: unknown = "httpStatus" in data ? data.httpStatus : undefined;
  return typeof status === "number" ? status : undefined;
}

/**
 * Creates a configured TanStack QueryClient with optimal defaults for executive dashboards.
 * 30-second stale time prevents aggressive refetching; retries skip non-retryable 401/403/404 errors.
 */
export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30 * 1000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          const status = readHttpStatus(error);
          return status === 401 || status === 403 || status === 404 ? false : failureCount < 2;
        },
      },
    },
  });
}

let clientQueryClient: QueryClient | undefined;

/**
 * Returns a stable QueryClient instance.
 * Recreates per-request on server to avoid cross-tenant contamination,
 * but reuses a singleton in the browser to preserve cached data.
 */
export function getQueryClient(): QueryClient {
  if (typeof window === "undefined") {
    return makeQueryClient();
  }
  if (!clientQueryClient) {
    clientQueryClient = makeQueryClient();
  }
  return clientQueryClient;
}

export function setClientQueryClient(client: QueryClient | undefined): void {
  clientQueryClient = client;
}

/**
 * tRPC's own fetcher contract, read off `httpBatchLink` rather than re-stated, so an injected
 * fetch is typed against the library that consumes it instead of against the DOM global.
 */
type TrpcFetcher = NonNullable<Parameters<typeof httpBatchLink>[0]["fetch"]>;

export interface CreateApiClientOptions {
  apiUrl?: string;
  fetch?: TrpcFetcher;
  getHeaders?: () =>
    | Record<string, string | undefined>
    | Promise<Record<string, string | undefined>>;
}

export function createApiClient(options?: CreateApiClientOptions) {
  const baseUrl = (options?.apiUrl ?? getApiBaseUrl()).replace(/\/+$/, "");
  const url = `${baseUrl}/trpc`;

  const transport = {
    url,
    transformer: superjson,
    ...(options?.fetch ? { fetch: options.fetch } : {}),
    async headers() {
      const customHeaders = options?.getHeaders ? await options.getHeaders() : {};
      const cleanHeaders: Record<string, string> = {};
      for (const [key, value] of Object.entries(customHeaders)) {
        if (value !== undefined) cleanHeaders[key] = value;
      }
      return cleanHeaders;
    },
  };
  return createTRPCClient<AppRouter>({
    links: [
      splitLink({
        // A sibling error must never retain a one-time credential in its batch metadata.
        condition: (operation) =>
          operation.path === "integrations.issue" || operation.path === "integrations.rotate",
        true: httpBatchLink({ ...transport, maxItems: 1 }),
        false: httpBatchLink(transport),
      }),
    ],
  });
}

export const trpcClient = createApiClient({
  ...(typeof window === "undefined" ? {} : { apiUrl: "" }),
  getHeaders: () => ({ "x-persona-request": "1" }),
  fetch(url, opts) {
    return fetch(url, {
      ...opts,
      // tRPC passes `signal?: AbortSignal`, lib.dom wants `AbortSignal | null`. Same request.
      signal: opts?.signal ?? null,
      credentials: typeof document === "undefined" ? "omit" : "include",
    });
  },
});

export const trpc = createTRPCOptionsProxy<AppRouter>({
  client: trpcClient,
  queryClient: getQueryClient,
});

export interface ApiProviderProps {
  children: ReactNode;
  queryClient?: QueryClient;
}

export function ApiProvider({ children, queryClient: customQueryClient }: ApiProviderProps) {
  const [queryClient] = useState(() => customQueryClient ?? getQueryClient());
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

// Re-export AppRouter and inferred types for consumer applications
export type { AppRouter, RouterInputs, RouterOutputs } from "@persona-os/api";
// Universal re-exports from TanStack Query
export {
  type DehydratedState,
  dehydrate,
  HydrationBoundary,
  QueryClient,
  QueryClientProvider,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
};
