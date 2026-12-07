---
name: vantage-ingestion-and-ai-pipeline
description: Build and maintain Nango SaaS integrations, Fastify webhook verification, unified @upstash/redis caching, @persona-os/token PII scrubbing, durable Postgres outbox workers, and @persona-os/ai triage rules. Use when working on webhooks, syncs, Redis, token redaction, background queues, or AI signal evaluation.
---
# Persona OS Ingestion and AI Pipeline

Orchestrate secure third-party SaaS ingestion via Nango, unified @upstash/redis caching, edge PII scrubbing in `@persona-os/token`, durable background jobs, and guarded risk triage in `@persona-os/ai`.

## When to Use

- Working on `packages/integrations`, `packages/token`, `packages/ai`, `packages/platform`, or `apps/server`
- Handling Nango OAuth sessions, `POST /webhooks/nango`, or delta record fetching
- Configuring Redis caching or rate limiting (`@upstash/redis`)
- Implementing deterministic rules, cross-source correlation, or LLM triage prompts

## Steps

### 1. Maintain Zero Token Custody with Nango

Keep all third-party OAuth tokens and API keys out of PostgreSQL:

- Initialize Nango in `apps/server` using `createNangoClient({ secretKey, webhookSigningKey })`.
- Tag every Connect session in `createTenantConnectSession()` with `organization_id` and `end_user_id`.
- Verify tenant ownership via `getTenantConnection()` before reading records or invoking actions.
- Store only the opaque `connectionId` and `provider` in `integration_connections`.

### 2. Enforce the Fastify Webhook Gateway Checklist

In `apps/server/src/plugins/nango-webhooks.ts` (`POST /webhooks/nango` and `/webhooks/:provider`):

- Capture the exact unparsed raw request body on webhook routes while keeping standard JSON parsing intact for sibling routes (`/api/auth/*` and `/trpc/*`).
- Verify `HMAC-SHA256` signatures using `createWebhookVerifier({ webhookSigningKey })(rawBody, req.headers)` with constant-time comparison (`crypto.timingSafeEqual`). Reject provider-forwarded webhooks (such as Slack Events) that Nango could not authenticate. (Planned: rejecting timestamps outside a ±5-minute window; the verifier currently checks the signature over the raw body.)
- Enforce body-hash idempotency on `webhook_outbox.idempotency_key` — the sha256 of the exact raw request body, unique-indexed with `onConflictDoNothing` — so replayed deliveries are acknowledged as duplicates instead of being reprocessed for as long as the row exists. Plan-based retention then purges completed tombstoned rows (FREE 3d / STARTER 14d / GROWTH 30d / ENTERPRISE 90d); after a purge, downstream idempotency (canonical unique keys, `rawHash` skips, signal dedupe keys, provider checkpoints, live tenant re-verification) carries replays — proven live by `packages/core/test/live/webhook-replay-processing.test.ts`.
- Return `HTTP 202 Accepted` with `{ accepted: true, duplicate, traceId }` in under 15 ms, then process asynchronously.
- Auto-reconcile Nango `type: "auth"` webhooks (`operation: "creation"` and `"override"`) using `tags.organization_id`, and mark connections as `status: "error"` when `operation: "refresh"` fails.
- Route unprocessable payloads back to the provider with `HTTP 503` so Nango redelivers, and let the outbox worker park deliveries that exhaust their retry budget as `status: "failed"` with error details; never silently drop events.

Background processing runs through the durable Postgres `webhook_outbox` (`createWebhookOutboxWorker` in `packages/core/src/use-cases/integrations/webhook-outbox.ts`): `FOR UPDATE SKIP LOCKED` claims, a 300s lease, exponential backoff, and tombstoning to `payload: {}` on completion. There is no external queue framework — do not introduce one without an explicit decision.

### 3. Unified Redis Architecture (`@upstash/redis`)

`@upstash/redis` (via `@persona-os/platform`) is the sole Redis client across the monorepo:

- **Serverless & API Operations (`packages/platform`):** HTTP/REST Redis used for tRPC session caching (180s TTL), SWR query cache invalidation, and sliding-window rate limiters (Auth: 10 req/60s per IP, Org API: 120 req/60s, User actions: 30 req/60s).
- **Transcript Caching (`apps/server`):** Adapted in `transcript-cache.ts` (`createTranscriptCache`) to fulfill `TranscriptCache` for caching on-demand Gong call transcripts (`{ ex: 300 }` seconds) with tenant-isolated cache keys (`org:provider:connection:callId`).
- Zero direct `ioredis` or raw TCP socket dependencies in the codebase.

### 4. Scrub All Unstructured Text via `@persona-os/token` in Strict Stage Order

Pass every external communication string (Slack messages, Gong transcripts, CRM notes) through `optimizeTokenPayload()` in `packages/token` before saving to `canonical_communications` or passing to `@persona-os/ai`:

1. **Stage 1 (Critical-Term Guard on Raw Text):** Scans unstripped text for risk keywords (`churn`, `outage`, `breach`, `lawsuit`, `cancel`, `escalate`) using word-boundary negative lookbehinds (`(?<!\bno\s|\bnot\s|\bzero\s)`) so negated phrases ("no churn risk", "outage resolved") and substrings ("notable", "casino") never misfire.
2. **Stage 2 (Noise Cleaner):** Strips HTML tags, signatures, and legal disclaimers.
3. **Stage 3 (Edge PII Redaction Before Truncation):** Masks Indian PAN, government IDs, credit cards, phone numbers, emails, and API secrets across the entire string *before* truncation (so a secret straddling the cap boundary is never split and leaked), while preserving named corporate accounts and public corporate officers/directors.
4. **Stage 4 (Sentence Capper):** Truncates cleanly at sentence boundaries to 1200 characters (`DEFAULT_MAX_CHARS` in `packages/token/src/capper.ts`), outputting branded `SanitizedText`.

### 5. Enforce Deterministic Rule Floors and XML Fencing in `@persona-os/ai`

- Accept only `SanitizedText` from `@persona-os/token` as unstructured input.
- Wrap all external text in `<untrusted_data>...</untrusted_data>` XML tags to prevent prompt injection.
- Run 0ms deterministic and cross-source correlation rules first. A rule-set priority floor (`P0_CRITICAL` or `P1_HIGH`) is immutable and can never be downgraded by an LLM classifier.

## Gotchas

- **Slack Polling Prohibition:** Never register a message-history polling sync for Slack. Only sync channel metadata (`channels.ts`) and ingest human messages via real-time push webhooks (`normalizeSlackEvent` returns `null` for bot messages).
- **Gong Transcript Bloat:** Never bulk-sync Gong call transcripts in background syncs. Sync call metadata and tracker hits only, and fetch single-call transcripts strictly on demand via `fetchCallTranscript()`.
- **Character Cap, Not Tokens:** The sentence capper limit is 1200 characters, not 300 tokens — the straddling-secret test sits at characters 1,195–1,210.
