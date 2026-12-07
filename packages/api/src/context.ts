import { getSession, toHeaders as normalizeHeaders, type SessionWithUser } from "@persona-os/auth";

import type { PersonaServices } from "./browser";

export type { SessionWithUser };

/**
 * Inbound parameters passed from transport handlers (Next.js route handlers or Fastify).
 */
export interface CreateTRPCContextOptions {
  headers?: Headers | Record<string, string | string[] | undefined> | undefined;
  req?:
    | {
        headers: Record<string, string | string[] | undefined>;
        id?: string;
        ip?: string;
        raw?: {
          once?: (event: string, listener: () => void) => void;
        };
      }
    | undefined;
  res?:
    | {
        raw?: {
          writableEnded?: boolean;
          once?: (event: string, listener: () => void) => void;
        };
      }
    | unknown;
  traceId?: string | undefined;
  ip?: string | undefined;
  auth?: SessionWithUser | null | undefined;
  abortSignal?: AbortSignal | undefined;
  services?: PersonaServices | undefined;
}

/**
 * Resolved request context available across all tRPC procedures.
 */
export interface TRPCContext {
  /** Incoming request headers. */
  headers: NonNullable<CreateTRPCContextOptions["headers"]>;
  /** Distributed tracing identifier for request correlation in logs. */
  traceId: string;
  /** Client IP address used for sliding-window rate limit counters. */
  ip: string;
  /** Authenticated user session or null if anonymous. */
  auth: SessionWithUser | null;
  /** Abort signal triggered when client disconnects or request closes before response completion. */
  abortSignal?: AbortSignal | undefined;
  services?: PersonaServices | undefined;
}

/**
 * Normalizes input headers into a standard WHATWG Headers instance.
 */
export { toHeaders } from "@persona-os/auth";

/** Client trace ids are accepted only in this shape, so logs cannot be poisoned or spoofed. */
const TRACE_ID_PATTERN = /^[A-Za-z0-9._-]{8,64}$/;

function isResponseWithRaw(res: unknown): res is {
  raw?: {
    writableEnded?: boolean | undefined;
    once?: ((event: string, listener: () => void) => void) | undefined;
  };
} {
  return typeof res === "object" && res !== null && "raw" in res;
}

/**
 * Constructs the contextual environment for each inbound tRPC invocation.
 * Resolves session from cookies/auth headers and extracts distributed trace identifiers.
 */
export async function createTRPCContext(opts: CreateTRPCContextOptions): Promise<TRPCContext> {
  const headers = opts.headers ?? opts.req?.headers ?? {};
  const headerBag = normalizeHeaders(headers);
  const clientTraceId = headerBag.get("x-trace-id");
  const traceId =
    opts.traceId ??
    (clientTraceId && TRACE_ID_PATTERN.test(clientTraceId)
      ? clientTraceId
      : (opts.req?.id ?? crypto.randomUUID()));

  const forwardedFor = headerBag.get("x-forwarded-for");
  const lastForwarded = forwardedFor
    ?.split(",")
    .map((ip) => ip.trim())
    .filter(Boolean)
    .pop();
  const ip = opts.ip ?? opts.req?.ip ?? lastForwarded ?? "127.0.0.1";

  const session = opts.auth !== undefined ? opts.auth : await getSession(headers);

  let abortSignal = opts.abortSignal;
  if (!abortSignal) {
    const controller = new AbortController();
    const rawRes = isResponseWithRaw(opts.res) ? opts.res.raw : undefined;

    if (rawRes?.once) {
      rawRes.once("close", () => {
        if (!rawRes.writableEnded) {
          controller.abort();
        }
      });
    }
    abortSignal = controller.signal;
  }

  return {
    headers,
    traceId,
    ip,
    auth: session,
    abortSignal,
    ...(opts.services ? { services: opts.services } : {}),
  };
}
