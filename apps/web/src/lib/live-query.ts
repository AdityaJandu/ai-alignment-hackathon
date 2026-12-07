/**
 * TanStack Query polling options for real-time executive dashboard widgets, plus the
 * non-blocking prefetch helper shared by server layouts and client views.
 */
export const liveQueryOptions = {
  refetchInterval: 15_000,
  refetchOnWindowFocus: true,
} as const;

/**
 * Initiates a non-blocking query prefetch and suppresses unhandled promise rejections so
 * the downstream Suspense and QueryErrorBoundary components own loading and error states.
 */
export function firePrefetch(promise: Promise<unknown>): void {
  promise.catch(() => {});
}
