/**
 * Gateway over the shared route table (`@persona-os/shared`): canonical `ROUTES`, `AppRoute`,
 * `SessionGuardInput`, and navigation guards.
 */
export {
  type AppRoute,
  ROUTES,
  resolveAuthRouteGuard,
  resolveInitialRoute,
  resolveProtectedRouteGuard,
  type SessionGuardInput,
} from "./shared";
