import { describe, expect, it } from "vitest";
import {
  ROUTES,
  resolveAuthRouteGuard,
  resolveInitialRoute,
  resolveProtectedRouteGuard,
  type SessionGuardInput,
} from "../src/index";

const guest: SessionGuardInput = { user: null };
const member: SessionGuardInput = { user: { id: "usr_1" } };

describe("shared route table", () => {
  it("serves the same paths on web and mobile", () => {
    expect(ROUTES.signIn).toBe("/sign-in");
    expect(ROUTES.signUp).toBe("/sign-up");
    expect(ROUTES.home).toBe("/");
  });
});

describe("resolveInitialRoute", () => {
  it("sends each session state to its landing route on cold start", () => {
    expect(resolveInitialRoute(guest)).toBe("/sign-in");
    expect(resolveInitialRoute(member)).toBe("/");
    expect(resolveInitialRoute(null)).toBe("/sign-in");
  });
});

describe("resolveAuthRouteGuard", () => {
  it("ejects an authenticated visitor from the credential screens to home", () => {
    expect(resolveAuthRouteGuard(member)).toBe("/");
    expect(resolveAuthRouteGuard(guest)).toBeNull();
  });
});

describe("resolveProtectedRouteGuard", () => {
  it("ejects protected screens to /sign-in when unauthenticated", () => {
    expect(resolveProtectedRouteGuard(guest)).toBe("/sign-in");
    expect(resolveProtectedRouteGuard(member)).toBeNull();
    expect(resolveProtectedRouteGuard()).toBe("/sign-in");
  });
});
