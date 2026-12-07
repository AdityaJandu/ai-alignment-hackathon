---
name: vantage-market-events-sec-edgar
description: Build the News and Market-Event platform: the MarketSourceAdapter contract, SEC EDGAR poller with per-entity watermark checkpoints (a shared 5 req/s limiter is planned), source license registry, three timestamps and reporting lag, creation-time watchlist resolution, per-tenant fan-out, and guarded AI explanations. Use whenever working on external events, watchlists, SEC filings, or news/exchange adapters.
---
# Persona OS Market Events and Watchlists

Ingest external regulatory filings (starting with US SEC EDGAR Form 8-K and Form D) and licensed news feeds with creation-time entity resolution, tenant routing, and zero-hallucination templated facts.

## When to Use

- Building or updating `packages/market/src/*`, `packages/core/src/use-cases/market/*`, `global_market_events`, `tenant_watchlists`, or `disputed_entity_mappings`
- Implementing the SEC EDGAR poller or commercial news / exchange disclosure adapters
- Building the watchlist candidate confirmation modal or external alert cards

## Steps

### 1. Implement the Pluggable `MarketSourceAdapter` Contract

Every external market feed in `packages/market` must output normalized `MarketEventCandidate` objects containing: `source`, `externalEventId`, `eventType`, `title` (`SanitizedText`), `sourceUrl`, `publisherName`, `displayLicense` (`link_only` | `headline_and_own_summary` | `full_text`), `occurredAt`, `publishedAt`, `sourceFirstSeenAt`, and `reportingLagSeconds`. Entities are resolved upstream via `resolveMarketEntityCandidates` (SEC ticker file, GLEIF, deterministic domain candidate) rather than embedded in the event. Adding a new source adapter must require zero changes to `@persona-os/core`, `@persona-os/ai`, or `@persona-os/ui`.

### 2. Enforce the Code-Level Source License Registry

Register every external source in the code-level `MARKET_SOURCE_POLICIES` registry (`packages/market/src/source-policy.ts`) with its `maxDisplayLicense` (`link_only | headline_and_own_summary | full_text`), `allowsDatasetAiProcessing` / `allowsPublisherContentAiProcessing`, `allowedAiInputFields`, `requiredDatasetAttribution`, and `ingestionEnabled`. Current entries: `sec_edgar` (full_text, enabled), `gdelt_news` (link_only, dataset AI processing only, attribution required), `google_news_rss` (disabled). Unknown sources fail closed. Enforce these rules structurally: the events table stores no full-text body (only `title`, `source_url`, and `publisher_name` are ever persisted), and the AI-input gate strips publisher headlines for `link_only` sources before any model call. Never use non-commercial/free developer news tiers or unlicensed web scrapers in staging or production.

### 3. Build the Four-Pillar Reliable SEC EDGAR Poller

- Poll per-entity `https://data.sec.gov/submissions/CIK{cik10}.json` for Form `8-K` statutory items (5.02, 1.01, 2.01, 2.02, 8.01) and `Form D`, including amendments (`8-K/A`, `D/A`, badged `[AMENDMENT]`), using User-Agent `Persona OSIntelligence/1.0 (security@vantage.ai)` (overridable via `SEC_EDGAR_USER_AGENT`).
- Planned: a shared distributed Upstash Redis token bucket capped at **5 requests per second** across all workers (50% safety buffer under the SEC's 10 req/s ceiling), with exponential backoff and jitter on HTTP 429/5xx/403. Implemented today: per-entity watermark pacing (`next_poll_at` — 20-minute clean cadence, 60 s backlog drain, 5-min-to-6-h exponential backoff on failure).
- Implement all four reliability safeguards:
  1. High-water mark checkpointing (`global_market_entities.source_watermarks` jsonb, advanced atomically per accession group).
  2. Per-entity `/submissions/CIK{10-digit}.json` polling for actively watched CIKs.
  3. (Planned) Nightly 23:00 ET reconciliation against official SEC daily `.idx` files to backfill any missed filings.
  4. (Planned) Weekly full-index reconciliation to mark withdrawn or corrected filings (`status = 'withdrawn'`).

### 4. Track Three Timestamps, Reporting Lag, and Composite Deduplication

- Persist `occurred_at` (actual event date in filing), `published_at` (SEC acceptance timestamp), and `source_first_seen_at` (with `created_at` as ingest time) on every event.
- Store `reporting_lag_seconds` (integer, `published_at - occurred_at`; null for news) and display it humanized via `humanizeReportingLag` from `@persona-os/shared` on 100% of external alert cards (e.g., `"Filed 3 days after the event"`).
- Deduplicate on the natural key `(market_entity_id, source, external_event_id)` with `onConflictDoNothing` (SEC external ids are `{accession}:{item}`, so multi-item 8-Ks emit one granular event per item; news external ids are the article URL).
- Amendments (`8-K/A`, `Form D/A`) keep the base event type and carry an `[AMENDMENT]` title badge rather than firing a duplicate alert. (Planned: parent linking via the `parentAccession` extracted-fact field, which exists but is not yet populated.)

### 5. Creation-Time Watchlist Resolution & Tenant-Isolated Fan-Out

- **Creation-Time Confirmation:** When a user adds a company to a watchlist, look up candidate matches (legal name, CIK, ticker, corporate domain) and display a confirmation modal. Keep the watch entry in `pending_confirmation` until the user explicitly confirms the target. Never run fuzzy auto-merges on the hot ingestion path.
- **System Routing Index (planned):** `entity_watchlist_index` mapping `(entity_type, entity_id)` -> `watching_org_ids[]`, deterministically rebuildable by scanning `tenant_watchlists`. Implemented today: shared facts live in the global tables `global_market_entities` and `global_market_events` (no `organization_id`, no RLS). Writes happen only from the ingestion engine on the composition-root connection, and `app_user` holds SELECT-only grants (migration 0023) so no tenant can inspect which other tenants watch a target.
- **Tenant-Isolated Fan-Out:** After an event is stored once, evaluate the Needle Gate (`packages/core/src/use-cases/market/needle-gate.ts`) and insert one signal per undisputed watcher (`dedupeKey: "market:{globalEventId}"`) strictly inside `withTenant(organizationId)` for each watching organization, then bump each tenant's cache version.

### 6. Deterministic Structured Priority & Guarded Explanation Validator

- Assign priority directly from structured fields with zero LLM calls:
  - `8-K` Item `5.02` (CEO/Director move) and Items `1.01` / `2.01` (M&A) -> `P1_HIGH` (emergency executive departure -> `P0_CRITICAL`).
  - `Form D` offering `amountMinor >= minFundingAmountMinor` -> `P1_HIGH` (below threshold -> `P2_MEDIUM`).
  - Routine `8-K` Item `2.02` -> `P2_MEDIUM`.
  - All other news floors at `P4_NOISE`, where the fast classifier decides freely (deterministic floors come from `determineMarketEventFloor` in `@persona-os/shared`).
- Build the alert card text from a deterministic factual template line plus at most one sentence prefixed `[AI Interpretation]`. Run a post-generation validator asserting every number, dollar figure, date, and entity name in the AI sentence exists verbatim in the source fields; if any token fails validation, drop the AI sentence and show only the factual template line.
- Preserve public corporate officer and director names in statutory filings while still redacting personal home addresses, phone numbers, emails, and government IDs.

### 7. Tenant-Isolated `Wrong Company` Feedback

When a user clicks `Wrong Company` on an external alert, immediately hide the match for that tenant and record a negative mapping in `disputed_entity_mappings` under `withTenant` so other tenants' watchlists are unaffected.

## Gotchas

- Never claim SEC EDGAR alerts arrive `"before it hits the news"`—EDGAR is a statutory confirmatory source (due up to 4 business days for 8-K and 15 calendar days for Form D).
- Keep commercial news adapters (such as Event Registry `eventUri` story clustering) and licensed Indian exchange disclosures (NSE/BSE Regulation 30) behind the exact same `MarketSourceAdapter` contract.
