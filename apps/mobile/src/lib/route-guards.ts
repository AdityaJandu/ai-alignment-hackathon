/**
 * Gateway over the shared route table (`@vantage/shared`): canonical `ROUTES`, `AppRoute`,
 * `SessionGuardInput`, and the tri-state navigation guards.
 * Href values use URL paths, not route-group segments, because Expo strips `(group)`
 * folders from the path.
 */
export {
  type AppRoute,
  ROUTES,
  resolveAuthRouteGuard,
  resolveInitialRoute,
  resolveProtectedRouteGuard,
  type SessionGuardInput,
} from "./shared";
