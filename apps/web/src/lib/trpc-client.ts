"use client";

export {
  ApiProvider,
  dehydrate,
  getQueryClient,
  HydrationBoundary,
  type QueryClient,
  type RouterInputs,
  type RouterOutputs,
  trpc,
  trpcClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@persona-os/api-client";
/**
 * Client-side tRPC v11 and TanStack Query v5 gateway for apps/web.
 * Feature modules and routes import query, mutation and cache helpers only from here.
 */
export { QueryErrorResetBoundary } from "@tanstack/react-query";
