---
name: fastify-best-practices
description: Guides Fastify backend development in Persona OS (apps/server): raw-body HMAC webhook gateway, <15ms 202 acknowledgment, tRPC Fastify adapter, Pino structured logging, and graceful lifecycle shutdown.
---
# Persona OS Fastify Backend Server

Enforce high-throughput, secure HTTP handling across `apps/server` using Fastify plugins and lifecycle hooks.

## When to Use

- Adding or modifying routes, plugins, or middleware in `apps/server`
- Handling incoming SaaS webhooks (`/webhooks/nango`, `/webhooks/:provider`)
- Configuring Fastify plugins (CORS, tRPC adapter, health checks)
- Managing server startup, shutdown hooks, and Pino logging

## Core Architectural Rules

### 1. Preserve Raw Body for HMAC Webhook Verification

Webhook signatures (such as Nango or Slack HMAC-SHA256) fail if whitespace or keys are mutated by a JSON parser. In `apps/server/src/plugins/nango-webhooks.ts`:

- Replace the default JSON content type parser with a raw string parser on webhook routes:
  ```typescript
  server.removeContentTypeParser("application/json");
  server.addContentTypeParser("application/json", { parseAs: "string" }, (_req, body, done) => {
    done(null, body);
  });
  ```
- Perform cryptographic verification on the unparsed raw string using `crypto.timingSafeEqual`.
- Keep standard JSON parsing intact for RPC and auth endpoints (`/trpc/*`, `/api/auth/*`).

### 2. Fast Webhook Acknowledgment (< 15 ms)

- Validate HMAC signature, check Redis idempotency (`SET NX EX 259200`), and immediately return `HTTP 202 Accepted` with `{ accepted: true, traceId: req.id }`.
- Never await long-running SaaS syncs, DB insertions, or AI calls in the webhook request handler.
- Dispatch work to durable background queues (Inngest) or managed microtasks.

### 3. tRPC Fastify Adapter

Mount tRPC procedures from `packages/api` using `fastifyTRPCPlugin`:
- Inject request context with resolved Better Auth sessions, database instances, and Redis rate limiters.
- Retain high-performance schema serialization via Fastify.

### 4. Graceful Shutdown & Lifecycle Management

- Track in-flight async tasks in a `pending` set and drain them in `server.addHook("onClose", ...)` so no in-flight webhook or batch is dropped during deployments.
- Close database connection pools and Redis TCP clients gracefully on shutdown.

## Gotchas

- Log correlation IDs (`traceId`, `organizationId`) with Pino; redact authorization headers, tokens, and raw payloads.
- Always use `req.id` as the authoritative request `traceId`.
