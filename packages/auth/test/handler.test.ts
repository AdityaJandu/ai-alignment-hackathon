import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  invalidateCacheGroup: vi.fn(),
  betterAuthHandler: vi.fn(),
}));

vi.mock("@persona-os/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@persona-os/platform")>()),
  isRedisConfigured: true,
  invalidateCacheGroup: mocks.invalidateCacheGroup,
}));

vi.mock("better-auth", () => ({
  betterAuth: () => ({
    handler: mocks.betterAuthHandler,
    api: {},
  }),
}));

import {
  auth,
  invalidateSessionCache,
} from "../src/index";
import { LEGACY_SESSION_KEY_PREFIX, sessionCacheKey } from "../src/session";

describe("@persona-os/auth cachedHandler proxy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const rawToken = "test-user-token";
  const expectedHash = createHash("sha256").update(rawToken).digest("hex");

  it("purges cached sessions on a credential write", async () => {
    mocks.betterAuthHandler.mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));

    await auth.handler(
      new Request("http://localhost:4000/api/auth/change-password", {
        method: "POST",
        headers: { cookie: `better-auth.session_token=${rawToken}` },
        body: JSON.stringify({ currentPassword: "a", newPassword: "b" }),
      }),
    );

    expect(mocks.invalidateCacheGroup).toHaveBeenCalledWith("auth:session:");
  });

  it("invalidates scoped session cache upon user sign-out", async () => {
    mocks.betterAuthHandler.mockResolvedValue(
      new Response(JSON.stringify({ success: true }), { status: 200 }),
    );

    const response = await auth.handler(
      new Request("http://localhost:4000/api/auth/sign-out", {
        method: "POST",
        headers: { cookie: `better-auth.session_token=${rawToken}` },
        body: JSON.stringify({}),
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.invalidateCacheGroup).toHaveBeenCalledWith(sessionCacheKey(expectedHash));
    // A session written by an older replica during a rollout must not outlive sign-out.
    expect(mocks.invalidateCacheGroup).toHaveBeenCalledWith(
      `${LEGACY_SESSION_KEY_PREFIX}${expectedHash}`,
    );
  });

  it("invalidateSessionCache helper purges auth:session: cache group or scoped key", async () => {
    await invalidateSessionCache();
    expect(mocks.invalidateCacheGroup).toHaveBeenCalledWith("auth:session:");

    mocks.invalidateCacheGroup.mockClear();
    await invalidateSessionCache(expectedHash);
    expect(mocks.invalidateCacheGroup).toHaveBeenCalledWith(`auth:session:v2:${expectedHash}`);
    expect(mocks.invalidateCacheGroup).toHaveBeenCalledWith(`auth:session:${expectedHash}`);
  });

  it("passes requests directly to better-auth", async () => {
    mocks.betterAuthHandler.mockResolvedValue(
      new Response(JSON.stringify({ user: { id: "u-1" } }), { status: 200 }),
    );

    const response = await auth.handler(
      new Request("http://localhost:4000/api/auth/session", { method: "GET" }),
    );

    expect(response.status).toBe(200);
    expect(mocks.invalidateCacheGroup).not.toHaveBeenCalled();
    expect(mocks.betterAuthHandler).toHaveBeenCalled();
  });
});
