import { randomUUID } from "node:crypto";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import {
  appRouter,
  type CreateTRPCContextOptions,
  createTRPCContext,
  fastifyTRPCPlugin,
  type PersonaServices,
} from "@persona-os/api";
import { auth, isTrustedRequestOrigin, toHeaders } from "@persona-os/auth";
import { authRateLimit } from "@persona-os/platform";
import Fastify, { type FastifyInstance } from "fastify";
import { mountMcp } from "./mcp/transport";
import { createServices, resolveMcpResource } from "./persona/services";

/** Options configuring Fastify server logging and diagnostics. */
export interface BuildServerOptions {
  logger?: boolean | { level?: string };
  mcpResource?: string | null;
  services?: PersonaServices;
  /**
   * Honor X-Forwarded-* headers when running behind a reverse proxy or load balancer, so
   * per-IP rate limits see real client addresses instead of the proxy's. Defaults to the
   * TRUST_PROXY env var; without it `req.ip` is the socket address, which behind a proxy is
   * shared by every caller and collapses the auth ceiling into a global lockout.
   */
  trustProxy?: boolean;
}

/** Minimal structured logger surface used by the tRPC error hook. */
export interface StructuredLogger {
  error(payload: Record<string, unknown>, message: string): void;
  warn(payload: Record<string, unknown>, message: string): void;
}

/** Client-caused protocol codes: expected, so they must not page anyone at error level. */
const CLIENT_ERROR_CODES = new Set([
  "BAD_REQUEST",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "PRECONDITION_FAILED",
  "PAYLOAD_TOO_LARGE",
  "METHOD_NOT_SUPPORTED",
  "UNPROCESSABLE_CONTENT",
  "TOO_MANY_REQUESTS",
  "CLIENT_CLOSED_REQUEST",
]);

/**
 * Request context the error hook can read, narrowed to the fields that are safe to log.
 */
export interface TRPCErrorLogInput {
  ctx?: { traceId?: string; userId?: string } | undefined;
  error: { code?: string | undefined; message: string; cause?: unknown };
  path?: string | undefined;
  type?: string | undefined;
}

/**
 * Logs tRPC request metadata without storing input or adapter error parameters.
 */
export function logTRPCError(log: StructuredLogger, opts: TRPCErrorLogInput): void {
  const payload = {
    traceId: opts.ctx?.traceId,
    path: opts.path,
    type: opts.type,
    userId: opts.ctx?.userId,
    code: opts.error.code ?? "INTERNAL_SERVER_ERROR",
  };

  if (CLIENT_ERROR_CODES.has(payload.code)) {
    log.warn(payload, "tRPC request rejected");
  } else {
    log.error(payload, "tRPC request failed");
  }
}

/**
 * Builds and configures the API Fastify server.
 */
export async function buildServer(opts?: BuildServerOptions): Promise<FastifyInstance> {
  const trustProxy = opts?.trustProxy ?? process.env.TRUST_PROXY === "true";
  const resource = resolveMcpResource(opts?.mcpResource);
  const services = opts?.services ?? createServices(resource);
  const server = Fastify({
    logger: opts?.logger ?? { level: process.env.LOG_LEVEL ?? "info" },
    genReqId: () => randomUUID(),
    trustProxy,
    routerOptions: { maxParamLength: 5000 },
  });

  await server.register(helmet);
  await server.register(cors, {
    origin: (origin, callback) => {
      if (!origin || isTrustedRequestOrigin(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
  });

  // Better Auth mount
  server.all("/api/auth/*", async (req, reply) => {
    const isSignOut = (req.url.split("?")[0] ?? "").endsWith("/sign-out");
    if (req.method !== "GET" && req.method !== "HEAD" && !isSignOut) {
      const decision = await authRateLimit.limit(req.ip);
      if (!decision.success) {
        return reply
          .code(429)
          .header("retry-after", String(Math.max(1, Math.ceil(decision.resetMs / 1000))))
          .send({ error: "Too many authentication requests", traceId: req.id });
      }
    }

    const host = req.headers.host ?? "localhost:4000";
    const url = `${req.protocol}://${host}${req.url}`;

    const reqHeaders = toHeaders(req.headers);

    const requestBody =
      req.method !== "GET" && req.method !== "HEAD" && req.body
        ? JSON.stringify(req.body)
        : undefined;

    const response = await auth.handler(
      new Request(url, {
        method: req.method,
        headers: reqHeaders,
        ...(requestBody === undefined ? {} : { body: requestBody }),
      }),
    );

    reply.status(response.status);
    for (const cookie of response.headers.getSetCookie()) {
      reply.header("set-cookie", cookie);
    }
    response.headers.forEach((value, key) => {
      if (key !== "set-cookie") reply.header(key, value);
    });

    const contentType = response.headers.get("content-type");
    if (contentType?.includes("application/json")) {
      return reply.send(await response.json());
    }
    return reply.send(await response.text());
  });

  // tRPC API mount
  await server.register(fastifyTRPCPlugin, {
    prefix: "/trpc",
    trpcOptions: {
      router: appRouter,
      createContext: (opts: CreateTRPCContextOptions) => createTRPCContext({ ...opts, services }),
      onError: (opts: TRPCErrorLogInput) => logTRPCError(server.log, opts),
    },
  });

  server.addHook("onSend", async (req, reply) => {
    reply.header("x-trace-id", req.id);
    if (req.url.startsWith("/trpc/")) reply.header("cache-control", "private, no-store");
  });

  server.get("/health", async (req) => ({
    status: "ok",
    traceId: req.id,
    timestamp: new Date().toISOString(),
  }));

  if (resource) {
    const origins =
      process.env.MCP_ALLOWED_ORIGINS?.split(",")
        .map((value) => value.trim())
        .filter(Boolean) ?? [];
    mountMcp(server, resource, services, origins);
  }

  return server;
}
