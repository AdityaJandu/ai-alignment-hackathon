/**
 * Canonical categorization of application-level failures.
 * Used to map domain exceptions to appropriate HTTP/tRPC status codes.
 */
export type AppErrorKind =
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "CONFLICT"
  | "INVALID_STATE"
  | "RATE_LIMITED"
  | "UNAVAILABLE"
  | "INTERNAL";

/**
 * Standard domain error across all Persona OS packages.
 * Carries an error kind to decouple application logic from transport-specific status codes.
 */
export class AppError extends Error {
  /** The semantic classification of the failure. */
  readonly kind: AppErrorKind;

  constructor(kind: AppErrorKind, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "AppError";
    this.kind = kind;
    // Restore prototype chain for environments targeting older JS standards
    Object.setPrototypeOf(this, AppError.prototype);
  }

  /** Failure caused by missing or invalid authentication credentials. */
  static unauthorized(message = "Unauthorized"): AppError {
    return new AppError("UNAUTHORIZED", message);
  }

  /** Failure caused by a missing record or non-existent entity. */
  static notFound(message = "Resource not found"): AppError {
    return new AppError("NOT_FOUND", message);
  }

  /** Failure caused by insufficient tenant permissions or role restrictions. */
  static forbidden(message = "Access denied"): AppError {
    return new AppError("FORBIDDEN", message);
  }

  /** Failure caused by duplicate records or conflicting state. */
  static conflict(message = "Conflict occurred"): AppError {
    return new AppError("CONFLICT", message);
  }

  /** Failure caused by invalid input parameters or unsupported workflow state. */
  static badRequest(message = "Invalid state or request"): AppError {
    return new AppError("INVALID_STATE", message);
  }

  /** Failure caused by exceeding request or execution quotas. */
  static rateLimited(message = "Rate limit exceeded"): AppError {
    return new AppError("RATE_LIMITED", message);
  }

  /** Failure caused by downstream service outages or temporary dependency degradation. */
  static unavailable(message = "Service unavailable"): AppError {
    return new AppError("UNAVAILABLE", message);
  }

  /** Unexpected system failures or unhandled internal errors. */
  static internal(message = "Internal application error"): AppError {
    return new AppError("INTERNAL", message);
  }
}

/**
 * Type guard for AppError.
 * Checks both prototype inheritance and duck typing to handle instances
 * crossing package boundaries or multiple bundled versions of this class.
 *
 * @param err - Unknown value caught from a try-catch block.
 * @returns True if the value matches AppError structure.
 */
export function isAppError(err: unknown): err is AppError {
  if (err instanceof AppError) {
    return true;
  }
  // `in` guards make each property known to exist, so `err.name` reads as unknown and is checked
  // rather than asserted. The structural branch exists because bundled copies of this class fail
  // `instanceof`.
  return (
    typeof err === "object" &&
    err !== null &&
    "kind" in err &&
    "name" in err &&
    typeof err.name === "string" &&
    err.name === "AppError"
  );
}
