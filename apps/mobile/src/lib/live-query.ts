/**
 * Non-blocking prefetch helper and the foreground-aware polling contract for mobile views.
 *
 * `liveQueryOptions` takes a foreground predicate instead of importing `AppState` itself:
 * apps/mobile logic tests run under `node --test`, which cannot load `react-native`, and a
 * web caller has no `AppState` to read. Callers pass `() => AppState.currentState === "active"`.
 */
export function liveQueryOptions(isForeground: () => boolean): {
  refetchInterval: () => number | false;
} {
  return {
    refetchInterval: () => (isForeground() ? 15_000 : false),
  };
}

/**
 * Initiates a non-blocking query prefetch and suppresses unhandled promise rejections so the
 * downstream Suspense and QueryErrorBoundary components manage loading and error states.
 */
export function firePrefetch(promise: Promise<unknown>): void {
  promise.catch(() => {});
}
