# Server integration wiring

Set `NANGO_SECRET_KEY` and `NANGO_WEBHOOK_SIGNING_KEY` together. With neither set, the server keeps auth and other APIs available; Nango-dependent procedures return `SERVICE_UNAVAILABLE` and the Nango webhook route is not mounted. Setting only one disables integrations the same way — integrations are enabled only when both credentials exist, so a partial configuration can never crash startup. The integration list still calls its read-only core use case.

Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` to enable the Gong transcript cache. The composition root adapts the unified `@persona-os/platform` Redis client to the integrations package's `TranscriptCache` contract: `get(key): Promise<unknown>` and `set(key, value, { EX: number }): Promise<unknown>`. The existing Gong action chooses tenant-scoped keys and `EX: 300`; the adapter passes that TTL to Redis unchanged (`{ ex: 300 }`). Without Redis configuration, no cache is injected.

The authenticated integration procedures are `list`, `createSession`, `confirmConnection`, `disconnect`, `syncNow`, and `fetchGongTranscript` (`getGongTranscript` remains an alias). `signals.feed` and `briefings.summary` also preserve the existing `signals.list` and `briefings.today` names. Organization and user IDs come only from the authenticated context. All provider inputs use the shared five-provider enum. Core use cases own authorization, connection verification, persistence, and sync behavior.

`POST /webhooks/nango` passes the exact raw request string and headers to the integrations package's HMAC verifier before parsing JSON. Rejected signatures/payloads return `401`; accepted webhooks return `202` with a trace ID before processing starts. `POST /webhooks/:provider` is a compatibility alias using the identical Nango verifier and handler, not an unsigned direct-provider endpoint. The provider URL never determines the organization or connection; only verified webhook data reaches the core use case. Nango forwards marked `unverified` are rejected by the verifier. Configure provider delivery through Nango.

Accepted webhooks are enqueued into `webhook_outbox` before acknowledging `202`, claimed fairly via `FOR UPDATE SKIP LOCKED` with bounded exponential backoff, and processed through the crash-safe 3-phase triage pipeline (`Tx 1` baseline → lock-free AI enrichment via `src/ai-adapter.ts` → `Tx 2` finalize).

The parent `handleNangoWebhook` use case verifies auth-event tenant tags against Nango, not trusting webhook tags alone. Sync events contain no tenant ID; resolving their tenant requires a verified Nango connection lookup owned by the integrations/core packages, not inference in this transport.

## Market Hub Worker

`startMarketMicroBatchWorker` runs an unref'd 60-second micro-batch ticker (disabled in test environments) that composes `@persona-os/market` adapters — and, when `AI_GATEWAY_API_KEY` is configured, the `@persona-os/ai` analyzer — via `createMarketDependencies`; without the key every event classifies deterministically and stays visible in both feeds. Each tick claims up to 3 due entities via `claimDueMarketEntitiesSql`, executes `syncMarketHubSlice` with loss-aware cursors (scheduled durable 24h reconciliation and per-filing accession safety), and updates `sourceHealth` telemetry across SEC EDGAR and GDELT feeds.
