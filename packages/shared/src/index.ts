import { z } from "zod";

export * from "react-error-boundary";
export * from "./routes";

/**
 * Supported international ISO 4217 currency identifiers.
 */
export const CurrencyCodeSchema = z.enum(["USD", "INR", "AED", "EUR", "GBP"]);
export type CurrencyCode = z.infer<typeof CurrencyCodeSchema>;

/**
 * Currency amount represented strictly in integer minor units (e.g. cents, paise).
 *
 * Floating-point numbers are prohibited for monetary amounts to eliminate
 * rounding errors across conversions, aggregates, and database storage.
 */
export const MoneyMinorSchema = z.object({
  amountMinor: z.bigint().or(z.number().int().safe()),
  currency: CurrencyCodeSchema,
});
export type MoneyMinor = z.infer<typeof MoneyMinorSchema>;

/**
 * Serializable `MoneyMinor` transport form: `<amountMinor>:<ISO 4217 code>` (e.g. `10000:USD`).
 */
export const moneyMinorStringSchema = z.string().regex(/^\d+:(USD|INR|AED|EUR|GBP)$/);
export type MoneyMinorString = z.infer<typeof moneyMinorStringSchema>;

const MONEY_CURRENCIES = CurrencyCodeSchema.options;

/**
 * Parses a money string back into exact `MoneyMinor` integer units.
 */
export function parseMoneyMinorString(value: MoneyMinorString): MoneyMinor {
  const match = /^(\d+):(USD|INR|AED|EUR|GBP)$/.exec(value);
  const digits = match?.[1];
  const currency = MONEY_CURRENCIES.find((code) => code === match?.[2]);
  if (digits === undefined || currency === undefined) {
    throw new Error(`Malformed money string: ${value}`);
  }
  return { amountMinor: BigInt(digits), currency };
}

/**
 * Formats exact minor units into the serializable money string form.
 */
export function formatMoneyMinorString(amountMinor: bigint, currency: string): MoneyMinorString {
  return moneyMinorStringSchema.parse(`${String(amountMinor)}:${currency}`);
}

/**
 * Standardized client-facing error category codes.
 */
export type AppErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "TOO_MANY_REQUESTS"
  | "NOT_FOUND"
  | "NETWORK_ERROR"
  | "INTERNAL_ERROR";

/**
 * User-facing normalized error representation for UI banners and error boundaries.
 */
export interface ParsedAppError {
  /** Machine-readable error code. */
  code: AppErrorCode;
  /** Short headline suitable for modal or card titles. */
  title: string;
  /** Detailed human-readable explanation. */
  message: string;
  /** Whether the user can safely retry the operation immediately. */
  isRetryable: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readTrpcCode(error: unknown): string | undefined {
  if (!isRecord(error)) {
    return undefined;
  }
  const data = error.data;
  return isRecord(data) && typeof data.code === "string" ? data.code : undefined;
}

function readTrpcMessage(error: unknown): string | undefined {
  return isRecord(error) && typeof error.message === "string" ? error.message : undefined;
}

/**
 * Classifies tRPC, HTTP, and runtime errors.
 */
export function parseAppError(error: unknown): ParsedAppError {
  if (!error) {
    return {
      code: "INTERNAL_ERROR",
      title: "Unknown Error",
      message: "An unexpected error occurred.",
      isRetryable: true,
    };
  }

  const trpcCode = readTrpcCode(error);
  const trpcMessage = readTrpcMessage(error);

  if (trpcCode === "UNAUTHORIZED") {
    return {
      code: "UNAUTHORIZED",
      title: "Authentication Required",
      message: trpcMessage || "Please sign in to continue.",
      isRetryable: false,
    };
  }

  if (trpcCode === "FORBIDDEN") {
    return {
      code: "FORBIDDEN",
      title: "Access Restricted",
      message: trpcMessage || "You do not have permission to access this resource.",
      isRetryable: false,
    };
  }

  if (trpcCode === "TOO_MANY_REQUESTS") {
    return {
      code: "TOO_MANY_REQUESTS",
      title: "Rate Limit Exceeded",
      message: trpcMessage || "Too many requests. Please wait a moment before trying again.",
      isRetryable: true,
    };
  }

  if (trpcCode === "NOT_FOUND") {
    return {
      code: "NOT_FOUND",
      title: "Not Found",
      message: trpcMessage || "The requested resource could not be found.",
      isRetryable: false,
    };
  }

  if (error instanceof Error) {
    if (error.message.includes("Network") || error.message.includes("fetch failed")) {
      return {
        code: "NETWORK_ERROR",
        title: "Connection Lost",
        message: "Unable to reach the server. Check your internet connection.",
        isRetryable: true,
      };
    }

    return {
      code: "INTERNAL_ERROR",
      title: "Something Went Wrong",
      message: error.message,
      isRetryable: true,
    };
  }

  return {
    code: "INTERNAL_ERROR",
    title: "System Error",
    message: String(error),
    isRetryable: true,
  };
}

export * from "./evaluation";
export * from "./memory";
export * from "./persona";
