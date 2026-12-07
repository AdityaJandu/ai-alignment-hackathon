---
name: vantage-pilot-measurement
description: Build feedback capture, shadow mode, the historical backtest harness, and the executive wins log for Vantage design-partner pilots. Use when adding feedback buttons, shadow_mode, backtest tooling, precision/recall reporting, or pilot controls.
---
# Vantage Pilot Measurement

Measure alert precision, critical-event recall, and detection lead time on real tenant data so pilot value is proven empirically.

## When to Use

- Wiring `Useful`, `Not Useful`, `Wrong Company`, or `Missed Signal` feedback actions
- Implementing `shadow_mode` or the historical backtest CLI/job runner
- Building the Executive Wins Log or pilot operator review queues

## Steps

### 1. Capture Tenant-Isolated Alert Feedback

Persist one-tap user feedback in `signal_feedback` (labels `critical | important | fyi | noise`, with `VALUABLE`/`NOT_IMPORTANT` shorthands) inside `withTenant`; watchlist disputes land in `disputed_entity_mappings` (see `vantage-market-events-sec-edgar`). Compute rolling alert precision per tenant (`Useful / (Useful + Not Useful)`) and surface feedback counts in pilot metrics without crossing tenant boundaries — today these counts feed the notification scorer's bounded calibration offset.

### 2. Support Silent Shadow Mode (`shadow_mode: true`)

Planned (no `shadow_mode` column exists yet). When an organization has `shadow_mode: true`:

- Run the full ingestion, normalization, token scrubbing, deterministic floor, and correlation pipeline normally and write signals to the database.
- Suppress all outbound push notifications and emails (`decidePush` logs the intended action to a shadow comparison audit log without dispatching).
- Generate a comparison summary showing the exact timestamp Vantage flagged each risk versus when the customer's team manually escalated it.

### 3. Build a Reproducible Historical Backtest Harness

Planned (no backtest runner exists yet). Provide a backtest runner that replays 60–90 days of historical SaaS exports or 12 months of SEC filings through the pipeline:

- Use the historical event's `occurredAt` / `publishedAt` timestamps via an injected clock—never wall-clock `Date.now()`.
- Compute and output **Critical-Event Recall**, **Alert Precision**, **Detection Lead Time**, and **Weekly Alert Budget Burn** against human reviewer labels.

### 4. Generate the Executive Wins Log

Planned. Maintain a tenant-scoped ledger of `P0_CRITICAL` and `P1_HIGH` signals where the user marked the alert `Useful` or recorded an intervention outcome (e.g., *"Flagged Tuesday -> Intervened Wednesday -> Deal Saved"*), formatted so an executive can export or share it in board updates.

### 5. Optional Pilot P0 Operator Hold Queue

Planned. Support an optional per-tenant pilot flag that holds outbound `P0_CRITICAL` mobile pushes in an operator review queue (with a 5-minute timeout SLA) during the first 14 days of a pilot to prevent uncalibrated 3 AM false alarms.

## Gotchas

- Verify with a test spy that `shadow_mode: true` makes zero calls to Expo push or Resend email clients.
- Never hardcode unmeasured precision or recall numbers in customer-facing UI templates.
