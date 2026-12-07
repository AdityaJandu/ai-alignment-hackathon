# @persona-os/core

Pure domain business logic and use cases for Persona OS. Completely framework-free (no HTTP, Next.js, or tRPC transport dependencies).

## Use Cases
- **Signals Feed (`src/use-cases/get-signals-feed.ts`)**: Retrieves prioritized signal stream (`P0_CRITICAL` through `P4_NOISE`) with role-based visibility and cursor pagination.
- **Executive Briefings (`src/use-cases/get-briefing-summary.ts`, `get-briefing-history.ts`)**: Aggregates unread high-priority signals, pipeline health, and generates daily executive digests.
- **Signal Actions (`src/use-cases/dismiss-signal.ts`, `record-signal-feedback.ts`)**: Records executive feedback labels (`critical`, `important`, `fyi`, `noise`) and dismisses signals.
- **Triage & Cross-Source Correlations (`src/use-cases/integrations/signal-triage.ts`, `correlation-rules.ts`)**: Crash-safe 3-phase persistence (`Tx 1` baseline → lock-free AI → `Tx 2` finalize) and cross-source patterns (`corr_silent_champion`, `corr_delivery_slip_committed_deal`, `corr_chronic_close_date_slip`).
- **Mode B & Detail Readers (`src/use-cases/chat-with-signal.ts`, `get-signal-slip.ts`)**: Contextual follow-up chat with citations and slip history under tenant RLS.
- **Notification Preferences (`src/use-cases/notification-preferences.ts`)**: User-tunable scoring profiles and feedback calibration.
- **Integration Ingestion & Sync (`src/use-cases/integrations/`)**:
  - `syncProviderDelta`: Orchestrates Nango delta sync, claims worker locks, normalizes records, and updates ingestion checkpoints.
  - `handleNangoWebhook`: Verifies incoming webhooks, validates tenant tags, and routes sync or message events.
  - `persistRecord`: Deterministically deduplicates and writes canonical records inside tenant transactions (`withTenant`).
- **Market Hub (`src/use-cases/market/`)**:
  - `syncMarketHubSlice`: Orchestrates multi-tenant market hub sync, enforces field-level AI input gates, preserves analyze-once facts, evaluates the mode-aware Needle Gate (priority/materiality rules active with an analyzer wired; bypassed for full deterministic-mode visibility without one), applies tenant relationship overlays, and manages loss-aware cursors (GDELT 250 cap, 90d retention horizon, scheduled durable 24h reconciliation, atomic SEC accession groups with partial-failure safety).
  - `listMarketFeed`, `getMarketEventDetail`: Serves pooled market events ordered by effective timestamp and `id DESC` before limits.
  - `watchlist`: Resolves entity candidates, manages tenant watchlists, and suppresses wrong-company mappings.

## Error Handling
All use cases throw domain `AppError` (`AppError.badRequest`, `AppError.notFound`, `AppError.forbidden`, `AppError.conflict`, `AppError.unavailable`), which transport adapters translate into client-safe protocol codes via `mapAppErrors()`.

## Testing
```bash
pnpm --filter @persona-os/core test
pnpm --filter @persona-os/core typecheck
```
