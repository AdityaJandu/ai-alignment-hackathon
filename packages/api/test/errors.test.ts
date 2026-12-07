import { AppError } from "@persona-os/platform";
import { TRPCError } from "@trpc/server";
import { describe, expect, it } from "vitest";
import { mapAppErrors } from "../src/errors";

/**
 * Asserts the rejection really is a TRPCError and returns it, so each test reads the cause off a
 * typed error instead of casting an unknown.
 */
function expectTrpcError(error: unknown): TRPCError {
  if (!(error instanceof TRPCError)) {
    throw new Error(`Expected a TRPCError, received ${String(error)}`);
  }
  return error;
}

describe("errors mapping", () => {
  it("keeps the original AppError as cause so the boundary can log its stack", async () => {
    const original = AppError.unavailable("Neon pool exhausted");

    const error = await mapAppErrors(() => {
      throw original;
    }).catch((err: unknown) => err);

    expect(expectTrpcError(error).cause).toBe(original);
  });

  it("preserves a cause for domain errors mapped to client-safe codes", async () => {
    const original = AppError.notFound("Signal is gone");

    const error = await mapAppErrors(() => {
      throw original;
    }).catch((err: unknown) => err);

    expect(expectTrpcError(error).cause).toBe(original);
  });

  it("maps AppError.unauthorized to TRPCError with UNAUTHORIZED code", async () => {
    await expect(
      mapAppErrors(() => {
        throw AppError.unauthorized("Authentication required");
      }),
    ).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      message: "Authentication required",
    });
  });

  it("maps AppError.notFound to TRPCError with NOT_FOUND code", async () => {
    await expect(
      mapAppErrors(async () => {
        throw AppError.notFound("Item was not found");
      }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Item was not found",
    });
  });

  it("maps AppError.forbidden to TRPCError with FORBIDDEN code", async () => {
    await expect(
      mapAppErrors(() => {
        throw AppError.forbidden("Access denied");
      }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Access denied",
    });
  });

  it("maps AppError.conflict to TRPCError with CONFLICT code", async () => {
    await expect(
      mapAppErrors(() => {
        throw AppError.conflict("Already syncing");
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Already syncing",
    });
  });

  it("maps AppError.badRequest to TRPCError with BAD_REQUEST code", async () => {
    await expect(
      mapAppErrors(() => {
        throw AppError.badRequest("Invalid input state");
      }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Invalid input state",
    });
  });

  it("passes native TRPCError through unchanged", async () => {
    const original = new TRPCError({ code: "UNAUTHORIZED", message: "Sign in required" });
    await expect(
      mapAppErrors(() => {
        throw original;
      }),
    ).rejects.toBe(original);
  });

  it("passes standard unknown Error through unchanged", async () => {
    const generic = new Error("DB connection timeout");
    await expect(
      mapAppErrors(() => {
        throw generic;
      }),
    ).rejects.toBe(generic);
  });

  it("returns result when no error is thrown", async () => {
    const res = await mapAppErrors(async () => ({ data: "ok" }));
    expect(res).toEqual({ data: "ok" });
  });
});
