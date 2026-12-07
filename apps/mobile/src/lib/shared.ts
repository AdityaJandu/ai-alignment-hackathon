/**
 * Gateway over `@vantage/shared`: domain contracts, error parsing and the
 * shared route table. `ErrorBoundary` is deliberately absent; apps/mobile keeps its own class
 * boundary in `components/query-error-boundary.tsx`, which is not DOM-render dependent.
 */
export {
  type AppErrorCode,
  type AppRoute,
  type FallbackProps,
  type MoneyMinor,
  MoneyMinorSchema,
  parseAppError,
  ROUTES,
  resolveAuthRouteGuard,
  resolveInitialRoute,
  resolveProtectedRouteGuard,
  type SessionGuardInput,
} from "@vantage/shared";
