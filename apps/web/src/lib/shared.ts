/**
 * Gateway over `@vantage/shared`: domain contracts, error parsing and the shared route table.
 */
export {
  type AppErrorCode,
  type AppRoute,
  ErrorBoundary as SharedErrorBoundary,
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
