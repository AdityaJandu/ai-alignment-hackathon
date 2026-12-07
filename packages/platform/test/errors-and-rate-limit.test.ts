import { describe, expect, it, vi } from "vitest";

vi.mock("@upstash/ratelimit", () => {
  return {
    Ratelimit: class MockRatelimit {
      prefix: string;
      analytics: boolean;
      constructor(opts: { prefix: string; analytics: boolean }) {
        this.prefix = opts.prefix;
        this.analytics = opts.analytics;
      }
      static slidingWindow = vi.fn((count, window) => ({ type: "sliding", count, window }));
      static fixedWindow = vi.fn((count, window) => ({ type: "fixed", count, window }));
    },
  };
});

import { AppError, isAppError } from "../src/errors";
import {
  aiGenerationRateLimit,
  authRateLimit,
  generalRateLimit,
  orgRateLimit,
} from "../src/rate-limit";

describe("Platform Package — Errors and Rate Limit", () => {
  describe("AppError and isAppError", () => {
    it("creates strongly-typed AppError instances with factory methods", () => {
      const unauthorized = AppError.unauthorized("Login required");
      expect(unauthorized.kind).toBe("UNAUTHORIZED");
      expect(unauthorized.message).toBe("Login required");

      const notFound = AppError.notFound("Item missing");
      expect(notFound.kind).toBe("NOT_FOUND");
      expect(notFound.message).toBe("Item missing");
      expect(notFound.name).toBe("AppError");
      expect(notFound instanceof Error).toBe(true);

      const forbidden = AppError.forbidden("Restricted area");
      expect(forbidden.kind).toBe("FORBIDDEN");

      const conflict = AppError.conflict("Slug already taken");
      expect(conflict.kind).toBe("CONFLICT");

      const badReq = AppError.badRequest("Invalid input");
      expect(badReq.kind).toBe("INVALID_STATE");

      const rateLimited = AppError.rateLimited("Slow down");
      expect(rateLimited.kind).toBe("RATE_LIMITED");

      const unavail = AppError.unavailable("Service down");
      expect(unavail.kind).toBe("UNAVAILABLE");

      const internal = AppError.internal("Crash");
      expect(internal.kind).toBe("INTERNAL");
    });

    it("isAppError type guard distinguishes AppError from standard Error and non-errors", () => {
      const appErr = AppError.notFound();
      const standardErr = new Error("Generic failure");
      const duckTypedAppErr = { name: "AppError", kind: "NOT_FOUND", message: "Mocked error" };

      expect(isAppError(appErr)).toBe(true);
      expect(isAppError(duckTypedAppErr)).toBe(true);
      expect(isAppError(standardErr)).toBe(false);
      expect(isAppError(null)).toBe(false);
      expect(isAppError(undefined)).toBe(false);
      expect(isAppError("error string")).toBe(false);
      expect(isAppError({ message: "just an object" })).toBe(false);
    });
  });

  describe("Rate Limiters", () => {
    it("configures canonical prefixes for all application rate limiters", () => {
      expect(authRateLimit.prefix).toBe("rl:auth");
      expect(generalRateLimit.prefix).toBe("rl:trpc");
      expect(orgRateLimit.prefix).toBe("rl:org");
      expect(aiGenerationRateLimit.prefix).toBe("rl:ai");
    });
  });
});
