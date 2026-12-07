import { describe, expect, it } from "vitest";
import {
  CurrencyCodeSchema,
  formatMoneyMinorString,
  MoneyMinorSchema,
  parseAppError,
  parseMoneyMinorString,
} from "../src/index";

describe("Shared Package Tests", () => {
  describe("CurrencyCodeSchema", () => {
    it("accepts supported currencies", () => {
      expect(CurrencyCodeSchema.parse("USD")).toBe("USD");
      expect(CurrencyCodeSchema.parse("INR")).toBe("INR");
      expect(CurrencyCodeSchema.parse("AED")).toBe("AED");
      expect(CurrencyCodeSchema.parse("EUR")).toBe("EUR");
      expect(CurrencyCodeSchema.parse("GBP")).toBe("GBP");
    });

    it("rejects unsupported currencies", () => {
      expect(() => CurrencyCodeSchema.parse("JPY")).toThrow();
      expect(() => CurrencyCodeSchema.parse("AUD")).toThrow();
    });
  });

  describe("MoneyMinorSchema", () => {
    it("accepts BigInt amountMinor", () => {
      const parsed = MoneyMinorSchema.parse({
        amountMinor: 5000000n,
        currency: "USD",
      });
      expect(parsed.amountMinor).toBe(5000000n);
      expect(parsed.currency).toBe("USD");
    });

    it("accepts integer number amountMinor", () => {
      const parsed = MoneyMinorSchema.parse({
        amountMinor: 25000,
        currency: "INR",
      });
      expect(parsed.amountMinor).toBe(25000);
      expect(parsed.currency).toBe("INR");
    });

    it("rejects floating point numbers to enforce zero-float policy", () => {
      expect(() =>
        MoneyMinorSchema.parse({
          amountMinor: 10.99,
          currency: "USD",
        }),
      ).toThrow();
    });

    it("formats and parses money minor string", () => {
      const formatted = formatMoneyMinorString(10000n, "USD");
      expect(formatted).toBe("10000:USD");
      const parsed = parseMoneyMinorString(formatted);
      expect(parsed.amountMinor).toBe(10000n);
      expect(parsed.currency).toBe("USD");
    });
  });

  describe("parseAppError", () => {
    it("handles null / undefined / falsy errors safely", () => {
      const res = parseAppError(null);
      expect(res.code).toBe("INTERNAL_ERROR");
      expect(res.isRetryable).toBe(true);
    });

    it("maps tRPC UNAUTHORIZED errors", () => {
      const res = parseAppError({
        data: { code: "UNAUTHORIZED" },
        message: "Session expired",
      });
      expect(res.code).toBe("UNAUTHORIZED");
      expect(res.title).toBe("Authentication Required");
      expect(res.message).toBe("Session expired");
      expect(res.isRetryable).toBe(false);
    });

    it("maps tRPC FORBIDDEN errors", () => {
      const res = parseAppError({
        data: { code: "FORBIDDEN" },
        message: "No access",
      });
      expect(res.code).toBe("FORBIDDEN");
      expect(res.title).toBe("Access Restricted");
      expect(res.isRetryable).toBe(false);
    });

    it("maps tRPC TOO_MANY_REQUESTS errors", () => {
      const res = parseAppError({
        data: { code: "TOO_MANY_REQUESTS" },
        message: "Rate limit reached",
      });
      expect(res.code).toBe("TOO_MANY_REQUESTS");
      expect(res.title).toBe("Rate Limit Exceeded");
      expect(res.isRetryable).toBe(true);
    });

    it("maps tRPC NOT_FOUND errors", () => {
      const res = parseAppError({
        data: { code: "NOT_FOUND" },
        message: "Resource not found",
      });
      expect(res.code).toBe("NOT_FOUND");
      expect(res.title).toBe("Not Found");
      expect(res.isRetryable).toBe(false);
    });

    it("detects network errors", () => {
      const res = parseAppError(new Error("fetch failed"));
      expect(res.code).toBe("NETWORK_ERROR");
      expect(res.title).toBe("Connection Lost");
      expect(res.isRetryable).toBe(true);

      const netRes = parseAppError(new Error("Network connection lost"));
      expect(netRes.code).toBe("NETWORK_ERROR");
    });

    it("handles generic Error instances", () => {
      const res = parseAppError(new Error("Database syntax error"));
      expect(res.code).toBe("INTERNAL_ERROR");
      expect(res.title).toBe("Something Went Wrong");
      expect(res.message).toBe("Database syntax error");
      expect(res.isRetryable).toBe(true);
    });

    it("handles string primitives as errors", () => {
      const res = parseAppError("Something bad occurred");
      expect(res.code).toBe("INTERNAL_ERROR");
      expect(res.message).toBe("Something bad occurred");
      expect(res.isRetryable).toBe(true);
    });
  });
});
