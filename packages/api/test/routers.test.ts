import { beforeEach, describe, expect, it, vi } from "vitest";

const authMocks = vi.hoisted(() => ({
  getSession: vi.fn<() => Promise<unknown>>().mockResolvedValue(null),
}));

vi.mock("@persona-os/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@persona-os/auth")>();
  return {
    ...actual,
    getSession: authMocks.getSession,
  };
});

import { appRouter, createCallerFactory } from "../src";

const createCaller = createCallerFactory(appRouter);

describe("tRPC Routers Unit Tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const authContext = {
    headers: {},
    traceId: "test-trace-id",
    ip: "127.0.0.1",
    auth: {
      user: {
        id: "usr_123",
        email: "test@example.com",
        name: "Test User",
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      session: {
        id: "ses_123",
        userId: "usr_123",
        token: "tok_123",
        expiresAt: new Date(Date.now() + 3600000),
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
  };

  const unauthContext = {
    headers: {},
    traceId: "test-trace-id",
    ip: "127.0.0.1",
    auth: null,
  };

  describe("health query", () => {
    it("returns status ok and a valid timestamp", async () => {
      const caller = createCaller(unauthContext);
      const res = await caller.health();
      expect(res.status).toBe("ok");
      expect(res.timestamp).toBeDefined();
    });
  });

  describe("authRouter", () => {
    it("session query returns null for unauthenticated visitors", async () => {
      const caller = createCaller(unauthContext);
      const res = await caller.auth.session();
      expect(res.user).toBeNull();
      expect(res.session).toBeNull();
    });

    it("session query returns user and session when authenticated", async () => {
      const caller = createCaller(authContext);
      const res = await caller.auth.session();
      expect(res.user?.id).toBe("usr_123");
      expect(res.session?.id).toBe("ses_123");
    });

    it("me query throws UNAUTHORIZED for unauthenticated visitors", async () => {
      const caller = createCaller(unauthContext);
      await expect(caller.auth.me()).rejects.toThrow("Unauthorized");
    });

    it("me query returns current user for authenticated callers", async () => {
      const caller = createCaller(authContext);
      const res = await caller.auth.me();
      expect(res.user?.id).toBe("usr_123");
      expect(res.session?.id).toBe("ses_123");
    });

    it("viewer query returns user and session when authenticated", async () => {
      const caller = createCaller(authContext);
      const res = await caller.auth.viewer();
      expect(res.user?.id).toBe("usr_123");
      expect(res.session?.id).toBe("ses_123");
      expect(res.session).not.toHaveProperty("token");
    });

    it("viewer query returns null user and session when unauthenticated", async () => {
      const caller = createCaller(unauthContext);
      const res = await caller.auth.viewer();
      expect(res.user).toBeNull();
      expect(res.session).toBeNull();
    });
  });
});
