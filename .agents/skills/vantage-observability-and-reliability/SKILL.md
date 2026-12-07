---
name: vantage-observability-and-reliability
description: Add trace_id propagation, structured logging, dead-letter queue handling, durable outbox processing, idempotent processing, connection-health telemetry, and source freshness indicators in Persona OS. Use when building or debugging webhooks, ingestion workers, background jobs, health banners, or ops alerts.
---
# Persona OS Observability and Reliability

Ensure zero silent failures: every webhook, background sync, normalizer error, or stalled feed must leave an observable trace and recover cleanly.

## When to Use

- Writing or updating `apps/server` webhook routes, outbox/market background workers, delta pollers, or normalizers
- Building connection-health banners or per-source freshness indicators in Web and Mobile
- Adding operational metrics, dead-letter queue replay tools, or heartbeat alerts

## Steps

### 1. End-to-End `traceId` Propagation

Generate a `traceId` at the HTTP/webhook gateway, return it in the `HTTP 202 Accepted` response (`{ accepted: true, duplicate, traceId }`), and pass it through the Fastify request log, the `x-trace-id` response header, tRPC context, and any dead-letter artifacts.

### 2. Checkpointed, Per-Tenant Durable Jobs

Persona OS has no external job framework; durable work runs through the Postgres `webhook_outbox` (`packages/core/src/use-cases/integrations/webhook-outbox.ts`) and the market micro-batch worker (`apps/server/src/market-worker.ts`):

- Outbox claims use `FOR UPDATE SKIP LOCKED` with a 300s lease, per-connection fairness, exponential backoff, and parking at `status: "failed"` after the retry budget (5 attempts), so a crashed worker's deliveries recover and one tenant's backlog never starves other tenants.
- The market worker runs single-flight (overlapping ticks are skipped) and claims at most 3 entities per tick.
- Advance `ingestion_checkpoints` (`lastCursor`, `lastModifiedAfter`) only after the downstream database transaction for that batch succeeds.

### 3. Dead-Letter Queue (`ingestion_dead_letter_queue`)

There is no `ingestion_dead_letter_queue` table yet (planned). The current parking place is `webhook_outbox`: a delivery that exhausts its retry budget parks at `status: "failed"` with its error preserved, and completed rows are tombstoned (`payload: {}`) so raw payloads stay transient. Never catch and swallow ingestion exceptions silently.

### 4. Connection Health & Reconnect States

Track explicit connection health on `integration_connections`: `connected`, `syncing`, `error` (with `lastError` populated on OAuth refresh failures, revoked tokens, or HTTP 401/403 responses), and `disconnected`. Surface an actionable reconnect banner in the UI whenever a connection enters `error`.

### 5. Source Freshness & Operational Heartbeats

- Render `"Last checked N minutes ago · Systems Normal"` per connected tool and external market source in the Feed header and Integrations settings (planned; the UI currently shows the absolute `lastSyncedAt`), switching to a degraded warning badge if a polled source misses two consecutive cycles.
- Trigger an operational alert if a standard business day produces zero ingested market filings by 18:00 ET.

### 6. Core Telemetry Metrics

Track and log: webhook acknowledgment latency (target under 15 ms P99), ingestion lag, outbox queue depth, dead-letter count, push delivery success rate, classifier latency, per-tenant weekly alert count, per-source `lastSyncedAt`, and SEC EDGAR Redis token-bucket utilization (once the planned limiter lands).

## Gotchas

- Keep the `POST /webhooks/nango` request handler strictly to raw-body HMAC verification, idempotency insert, and async job enqueue so acknowledgment stays under 15 ms.
- Never display an external source outage or revoked OAuth token as an empty "all quiet" feed—always show the source health state.
