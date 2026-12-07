/**
 * Canonical route paths and navigation guards (sign-in, sign-up, home).
 * Shared verbatim by apps/web and apps/mobile.
 */
export const ROUTES = {
  signIn: "/sign-in",
  signUp: "/sign-up",
  home: "/",
} as const;

export type AppRoute = (typeof ROUTES)[keyof typeof ROUTES];

export interface SessionGuardInput {
  user?: { id: string } | null;
}

/**
 * Resolves the landing route for a cold start or a post-sign-in redirect.
 */
export function resolveInitialRoute(data?: SessionGuardInput | null): AppRoute {
  if (!data?.user) return ROUTES.signIn;
  return ROUTES.home;
}

/**
 * Guard for the auth group: credential screens (/sign-in, /sign-up).
 * Redirects authenticated users to home.
 */
export function resolveAuthRouteGuard(
  data?: SessionGuardInput | null,
): AppRoute | null {
  if (data?.user) return ROUTES.home;
  return null;
}

/**
 * Guard for authenticated application screens.
 * Redirects unauthenticated visitors to /sign-in.
 */
export function resolveProtectedRouteGuard(
  data?: SessionGuardInput | null,
): AppRoute | null {
  if (!data?.user) return ROUTES.signIn;
  return null;
}
