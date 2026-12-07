import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ROUTES,
  resolveAuthRouteGuard,
  resolveInitialRoute,
  resolveProtectedRouteGuard,
} from "./route-guards.ts";

const guest = { user: null };
const member = { user: { id: "user-1" } };

describe("resolveInitialRoute", () => {
  it("sends guests to sign-in", () => {
    assert.equal(resolveInitialRoute(guest), "/sign-in");
  });

  it("sends members to home", () => {
    assert.equal(resolveInitialRoute(member), "/");
    assert.equal(resolveInitialRoute(null), "/sign-in");
  });
});

describe("resolveAuthRouteGuard", () => {
  it("ejects signed-in users from the credential screens", () => {
    assert.equal(resolveAuthRouteGuard(member), "/");
  });

  it("leaves guests alone on the credential screens", () => {
    assert.equal(resolveAuthRouteGuard(guest), null);
  });
});

describe("resolveProtectedRouteGuard", () => {
  it("fails closed to sign-in when the session is missing", () => {
    assert.equal(resolveProtectedRouteGuard(guest), "/sign-in");
    assert.equal(resolveProtectedRouteGuard(), "/sign-in");
  });

  it("allows members through", () => {
    assert.equal(resolveProtectedRouteGuard(member), null);
  });
});

describe("ROUTES", () => {
  it("uses URL paths with no route-group segments", () => {
    for (const value of [ROUTES.signIn, ROUTES.signUp, ROUTES.home]) {
      assert.equal(value.includes("("), false, `${value} must not contain a route group`);
    }
  });
});
