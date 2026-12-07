import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

function sha256(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

const mocks = vi.hoisted(() => ({
  getCachedData: vi.fn(),
  setCachedData: vi.fn(),
  authGetSession: vi.fn(),
  invalidateSessionCache: vi.fn(),
}));

vi.mock("@persona-os/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@persona-os/platform")>()),
  isRedisConfigured: true,
  getCachedData: mocks.getCachedData,
  setCachedData: mocks.setCachedData,
}));

vi.mock("../src/index", () => ({
  auth: {
    api: {
      getSession: mocks.authGetSession,
    },
  },
  invalidateSessionCache: mocks.invalidateSessionCache,
}));

import {
  getSession,
  SESSION_CACHE_TTL_SECONDS,
  sessionCacheKey,
  sessionCacheSpec,
} from "../src/session";

function betterAuthSession(userId = "user-1") {
  return {
    user: {
      id: userId,
      name: "Ada",
      email: `${userId}@acme.com`,
      emailVerified: true,
      image: null,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    },
    session: {
      id: `session-for-${userId}`,
      userId,
      token: `token-for-${userId}`,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      expiresAt: new Date("2027-01-01T00:00:00.000Z"),
      ipAddress: null,
      userAgent: null,
    },
  };
}

describe("@persona-os/auth getSession", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns cached session immediately on cache hit with cookie", async () => {
    const session = betterAuthSession("user-1");
    mocks.getCachedData.mockResolvedValue(session);

    const result = await getSession({
      cookie: "better-auth.session_token=test-token-123",
    });

    expect(result).toEqual(session);
    expect(mocks.getCachedData).toHaveBeenCalledWith(
      `auth:session:v2:${sha256("test-token-123")}`,
      sessionCacheSpec,
    );
    expect(mocks.authGetSession).not.toHaveBeenCalled();
  });

  it("reads the session through the v2 namespace so a pre-codec entry is never served", () => {
    expect(sessionCacheKey("abc")).toBe("auth:session:v2:abc");
  });

  it("extracts __Secure- prefixed session token", async () => {
    const session = betterAuthSession("user-sec");
    mocks.getCachedData.mockResolvedValue(session);

    const result = await getSession({
      cookie: "__Secure-better-auth.session_token=secure-token-abc",
    });

    expect(result).toEqual(session);
    expect(mocks.getCachedData).toHaveBeenCalledWith(
      `auth:session:v2:${sha256("secure-token-abc")}`,
      sessionCacheSpec,
    );
  });

  it("extracts token from Authorization: Bearer header", async () => {
    const session = betterAuthSession("user-bearer");
    mocks.getCachedData.mockResolvedValue(session);

    const result = await getSession({
      authorization: "Bearer bearer-token-xyz",
    });

    expect(result).toEqual(session);
    expect(mocks.getCachedData).toHaveBeenCalledWith(
      `auth:session:v2:${sha256("bearer-token-xyz")}`,
      sessionCacheSpec,
    );
    expect(mocks.authGetSession).not.toHaveBeenCalled();
  });

  it("fetches from Better Auth on cache miss and stores the session under the family spec", async () => {
    mocks.getCachedData.mockResolvedValue(null);
    mocks.authGetSession.mockResolvedValue(betterAuthSession("user-fresh"));

    const result = await getSession({
      cookie: "better-auth.session_token=miss-token",
    });

    expect(result?.user.id).toBe("user-fresh");
    expect(mocks.authGetSession).toHaveBeenCalled();
    expect(mocks.setCachedData).toHaveBeenCalledWith(
      `auth:session:v2:${sha256("miss-token")}`,
      expect.objectContaining({ user: expect.objectContaining({ id: "user-fresh" }) }),
      sessionCacheSpec,
      SESSION_CACHE_TTL_SECONDS,
    );
  });

  it("handles empty / unauthenticated headers without caching", async () => {
    mocks.authGetSession.mockResolvedValue(null);

    const result = await getSession({});

    expect(result).toBeNull();
    expect(mocks.getCachedData).not.toHaveBeenCalled();
    expect(mocks.authGetSession).toHaveBeenCalled();
    expect(mocks.setCachedData).not.toHaveBeenCalled();
  });

  it("returns null when auth.api.getSession throws an exception", async () => {
    mocks.getCachedData.mockResolvedValue(null);
    mocks.authGetSession.mockRejectedValue(new Error("Database connection down"));

    const result = await getSession({
      cookie: "better-auth.session_token=err-token",
    });

    expect(result).toBeNull();
  });

  it("refetches and purges instead of serving a cached session that has expired", async () => {
    const expired = betterAuthSession("user-exp");
    expired.session.expiresAt = new Date("2020-01-01T00:00:00.000Z");
    mocks.getCachedData.mockResolvedValue(expired);
    mocks.authGetSession.mockResolvedValue(betterAuthSession("user-fresh"));

    const result = await getSession({
      cookie: "better-auth.session_token=exp-token",
    });

    expect(result?.user.id).toBe("user-fresh");
    expect(mocks.authGetSession).toHaveBeenCalled();
    expect(mocks.invalidateSessionCache).toHaveBeenCalledWith(sha256("exp-token"));
  });
});
