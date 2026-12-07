import { TRPCError } from "@trpc/server";
import { describe, expect, it } from "vitest";
import {
  appRouter,
  createCallerFactory,
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
  rateLimitedProcedure,
} from "../src";

const createCaller = createCallerFactory(appRouter);
const procedureTestRouter = createTRPCRouter({
  testPublic: publicProcedure.query(() => ({ ok: true })),
  testProtected: protectedProcedure.query(({ ctx }) => ({ ok: true, userId: ctx.user.id })),
  testRateLimited: rateLimitedProcedure.mutation(() => ({ ok: true })),
});
const createProcedureCaller = createCallerFactory(procedureTestRouter);

describe("tRPC Procedures & Security", () => {
  it("allows unauthenticated calls to publicProcedure", async () => {
    const caller = createCaller({
      headers: {},
      traceId: "test-trace",
      ip: "127.0.0.1",
      auth: null,
    });

    const result = await caller.health();
    expect(result.status).toBe("ok");
    expect(result.timestamp).toBeDefined();
  });

  it("throws UNAUTHORIZED for protectedProcedure when session is null", async () => {
    const caller = createCaller({
      headers: {},
      traceId: "test-trace",
      ip: "127.0.0.1",
      auth: null,
    });

    await expect(caller.auth.me()).rejects.toThrow("Unauthorized");
  });

  it("succeeds for protectedProcedure when valid session exists", async () => {
    const caller = createCaller({
      headers: {},
      traceId: "test-trace",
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
    });

    const me = await caller.auth.me();
    expect(me.user.id).toBe("usr_123");
  });

  it("masks internal 500 errors in production while preserving domain message in development", () => {
    const originalEnv = process.env.NODE_ENV;
    const formatter = appRouter._def._config.errorFormatter;
    const internalShape = {
      message: "Sensitive database failure at postgres://admin:secret@db.internal:5432/app",
      code: -32603 as const,
      data: { code: "INTERNAL_SERVER_ERROR" as const, httpStatus: 500, path: "test" },
    };
    const domainShape = {
      message: "Resource not found",
      code: -32004 as const,
      data: { code: "NOT_FOUND" as const, httpStatus: 404, path: "test" },
    };

    try {
      process.env.NODE_ENV = "production";
      const masked = formatter({
        error: new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: internalShape.message,
        }),
        type: "query",
        path: "test",
        input: undefined,
        ctx: undefined,
        shape: internalShape,
      });
      expect(masked.message).toBe("Internal server error");

      const domainInProd = formatter({
        error: new TRPCError({
          code: "NOT_FOUND",
          message: domainShape.message,
        }),
        type: "query",
        path: "test",
        input: undefined,
        ctx: undefined,
        shape: domainShape,
      });
      expect(domainInProd.message).toBe("Resource not found");

      process.env.NODE_ENV = "development";
      const unmasked = formatter({
        error: new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: internalShape.message,
        }),
        type: "query",
        path: "test",
        input: undefined,
        ctx: undefined,
        shape: internalShape,
      });
      expect(unmasked.message).toBe(internalShape.message);
    } finally {
      process.env.NODE_ENV = originalEnv;
    }
  });
});
