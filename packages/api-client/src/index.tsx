"use client";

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
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import type { AppRouter } from "@vantage/api";
import { type ReactNode, useState } from "react";
import superjson from "superjson";

/**
 * Resolves the active Vantage API root URL based on execution environment.
 * Prioritizes INTERNAL_API_URL for containerized server-to-server networks,
 * followed by EXPO_PUBLIC_API_URL for mobile, NEXT_PUBLIC_API_URL for web,
 * and relative paths ("") for browser environments.
 *
 * @returns Base API URL string.
 */
export function getApiBaseUrl(): string {
  if (process.env.INTERNAL_API_URL) {
    return process.env.INTERNAL_API_URL;
  }
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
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
 * but reuses a singleton in client environments (browser or React Native) to preserve memory and cache.
 */
export function getQueryClient(): QueryClient {
  const isClient =
    typeof window !== "undefined" ||
    (typeof navigator !== "undefined" && navigator.product === "ReactNative");

  if (!isClient) {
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

let authTokenGetter: (() => string | null | Promise<string | null>) | undefined;

export function setAuthTokenGetter(getter: () => string | null | Promise<string | null>) {
  authTokenGetter = getter;
}

export function createApiClient(options?: CreateApiClientOptions) {
  const baseUrl = (options?.apiUrl ?? getApiBaseUrl()).replace(/\/+$/, "");
  const url = `${baseUrl}/trpc`;

  return createTRPCClient<AppRouter>({
    links: [
      httpBatchLink({
        url,
        transformer: superjson,
        // Omitted when absent: tRPC's option type takes FetchEsque, not an explicit undefined.
        ...(options?.fetch ? { fetch: options.fetch } : {}),
        async headers() {
          const customHeaders = options?.getHeaders ? await options.getHeaders() : {};
          const token = authTokenGetter ? await authTokenGetter() : null;
          const cleanHeaders: Record<string, string> = {};
          const hasCustomAuth = Object.keys(customHeaders).some(
            (k) => k.toLowerCase() === "authorization",
          );
          if (token && !hasCustomAuth) {
            cleanHeaders.authorization = `Bearer ${token}`;
          }
          for (const [k, v] of Object.entries(customHeaders)) {
            if (v !== undefined) cleanHeaders[k] = v;
          }
          return cleanHeaders;
        },
      }),
    ],
  });
}

export const trpcClient = createApiClient({
  fetch(url, opts) {
    /**
     * Native builds are bearer-only, so ask the platform not to send or store a session cookie
     * that sign-out cannot reach. Best-effort: React Native has historically listed `omit` as
     * unreliable, so the server-side revocation in apps/server is what actually ends a session.
     */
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
export type { AppRouter, RouterInputs, RouterOutputs } from "@vantage/api";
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
