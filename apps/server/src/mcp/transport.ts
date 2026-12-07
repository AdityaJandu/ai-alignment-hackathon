import { toNodeHandler } from "@modelcontextprotocol/node";
import { type AuthInfo, createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import type { PersonaServices } from "@persona-os/api";
import type { ConnectionActor } from "@persona-os/core";
import { createRateLimiter } from "@persona-os/platform";
import type { FastifyInstance } from "fastify";
import { MCP_INSTRUCTIONS, registerTools } from "./tools";

const MAX_BODY = 16 * 1024;

export function mountMcp(
  server: FastifyInstance,
  resource: URL,
  services: PersonaServices,
  allowedOrigins: readonly string[],
) {
  const perIp = createRateLimiter({ prefix: "rl:mcp:ip", max: 120, windowSeconds: 60 });
  const perUser = createRateLimiter({ prefix: "rl:mcp:user", max: 60, windowSeconds: 60 });
  const perConnection = createRateLimiter({
    prefix: "rl:mcp:connection",
    max: 30,
    windowSeconds: 60,
  });
  const identity = new WeakMap<AuthInfo, ConnectionActor>();
  const handler = createMcpHandler(
    ({ authInfo }) => {
      const actor = authInfo ? identity.get(authInfo) : undefined;
      if (!actor) throw new Error("MCP identity unavailable");
      const instance = new McpServer(
        { name: "persona-os", version: "1.0.0" },
        { instructions: MCP_INSTRUCTIONS },
      );
      registerTools(instance, actor, services.persona);
      return instance;
    },
    {
      legacy: "stateless",
      maxRequestBodySize: MAX_BODY,
      maxSubscriptions: 1,
      onerror: () => server.log.debug("MCP request rejected"),
    },
  );
  const node = toNodeHandler(
    {
      fetch(request, options) {
        const headers = new Headers(request.headers);
        headers.delete("authorization");
        headers.delete("cookie");
        return handler.fetch(
          new Request(request, {
            headers,
            signal: AbortSignal.any([request.signal, AbortSignal.timeout(8_000)]),
          }),
          options,
        );
      },
    },
    { maxRequestBodySize: MAX_BODY },
  );

  server.addHook("preClose", () => handler.close());
  server.route({
    method: ["POST", "GET", "DELETE"],
    url: "/mcp",
    bodyLimit: MAX_BODY,
    errorHandler(error, req, reply) {
      const status = error.statusCode === 413 ? 413 : error.statusCode === 415 ? 415 : 400;
      reply
        .header("cache-control", "no-store")
        .header("x-trace-id", req.id)
        .status(status)
        .send({
          jsonrpc: "2.0",
          id: null,
          error: {
            code: status === 400 ? -32700 : -32000,
            message: status === 400 ? "Invalid JSON request" : "Request body rejected",
          },
        });
    },
    async onRequest(req, reply) {
      reply.header("x-trace-id", req.id).header("cache-control", "no-store");
      const deny = (status: number, message: string) =>
        reply.code(status).send({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32000, message },
        });
      if (
        req.headers.host?.toLowerCase() !== resource.host ||
        (req.headers.origin !== undefined && !allowedOrigins.includes(req.headers.origin))
      ) {
        return deny(403, "Origin or host rejected");
      }
      const limit = await perIp.limit(req.ip);
      if (!limit.success) {
        reply.header("retry-after", String(Math.max(1, Math.ceil(limit.resetMs / 1000))));
        return deny(429, "Request limit reached");
      }
      const token = /^Bearer ([^\s]{1,100})$/i.exec(req.headers.authorization ?? "")?.[1];
      let actor: ConnectionActor | null;
      try {
        actor = token ? await services.integrations.verify(token) : null;
      } catch {
        req.log.error({ traceId: req.id }, "MCP credential verification unavailable");
        return deny(503, "Credential verification unavailable");
      }
      if (!actor) {
        reply.header("www-authenticate", 'Bearer realm="persona-os"');
        return deny(401, "Connection required");
      }
      const connectionQuota = await perConnection.limit(actor.connectionId);
      const quota = connectionQuota.success ? await perUser.limit(actor.userId) : connectionQuota;
      if (!quota.success) {
        reply.header("retry-after", String(Math.max(1, Math.ceil(quota.resetMs / 1000))));
        return deny(429, "Request limit reached");
      }
      const info: AuthInfo = {
        token: "verified",
        clientId: actor.connectionId,
        scopes: [...actor.scopes],
      };
      identity.set(info, actor);
      Object.assign(req.raw, { auth: info });
    },
    async handler(req, reply) {
      for (const [key, value] of Object.entries(reply.getHeaders())) {
        if (value !== undefined) reply.raw.setHeader(key, value);
      }
      reply.hijack();
      await node(Object.assign(req.raw, { method: req.method, url: req.url }), reply.raw, req.body);
    },
  });
}
