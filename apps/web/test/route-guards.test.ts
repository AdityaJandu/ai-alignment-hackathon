import { describe, expect, it } from "vitest";

import {
  ROUTES,
  resolveAuthRouteGuard,
  resolveInitialRoute,
  resolveProtectedRouteGuard,
  type SessionGuardInput,
} from "@/lib/route-guards";

const guest: SessionGuardInput = { user: null };
const member: SessionGuardInput = { user: { id: "usr_1" } };

describe("web route guards", () => {
  it("sends each session state to its landing route on cold start", () => {
    expect(resolveInitialRoute(guest)).toBe("/sign-in");
    expect(resolveInitialRoute(member)).toBe("/");
    expect(resolveInitialRoute(null)).toBe("/sign-in");
  });

  it("ejects an authenticated visitor from the credential screens", () => {
    expect(resolveAuthRouteGuard(member)).toBe("/");
    expect(resolveAuthRouteGuard(guest)).toBeNull();
  });

  it("ejects protected screens to /sign-in when unauthenticated", () => {
    expect(resolveProtectedRouteGuard(guest)).toBe("/sign-in");
    expect(resolveProtectedRouteGuard(member)).toBeNull();
    expect(resolveProtectedRouteGuard()).toBe("/sign-in");
  });
});
