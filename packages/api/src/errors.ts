import { type AppError, type AppErrorKind, isAppError } from "@persona-os/platform";
import { TRPCError } from "@trpc/server";

/**
 * Transport-side mapping from application errors to tRPC protocol errors.
 *
 * Application/domain code throws AppError (framework-free). Adapters map it to
 * a client-safe TRPCError. TRPCError and unknown errors are rethrown unchanged;
 * tRPC's init errorFormatter sanitizes 500 internal errors for clients in production.
 */
const KIND_TO_TRPC_CODE: Record<AppErrorKind, TRPCError["code"]> = {
  UNAUTHORIZED: "UNAUTHORIZED",
  NOT_FOUND: "NOT_FOUND",
  FORBIDDEN: "FORBIDDEN",
  CONFLICT: "CONFLICT",
  INVALID_STATE: "BAD_REQUEST",
  RATE_LIMITED: "TOO_MANY_REQUESTS",
  UNAVAILABLE: "INTERNAL_SERVER_ERROR",
  INTERNAL: "INTERNAL_SERVER_ERROR",
};

/**
 * Takes the narrowed error `mapAppErrors` already identified as a domain failure, so this mapping
 * never has to assume a shape it was handed.
 */
export function appErrorToTRPCError(err: AppError): TRPCError {
  return new TRPCError({
    code: KIND_TO_TRPC_CODE[err.kind] ?? "INTERNAL_SERVER_ERROR",
    message: err.message,
    // Keeps the domain error (and its stack) reachable from the transport error hook, which is
    // the only place the request's traceId is known.
    cause: err,
  });
}

/**
 * Runs an application usecase inside a tRPC adapter, mapping AppError to its
 * client-safe TRPCError equivalent. TRPCError and unknown errors pass through
 * unchanged to preserve existing transport behavior.
 */
export async function mapAppErrors<T>(run: () => Promise<T> | T): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (isAppError(err)) throw appErrorToTRPCError(err);
    throw err;
  }
}
