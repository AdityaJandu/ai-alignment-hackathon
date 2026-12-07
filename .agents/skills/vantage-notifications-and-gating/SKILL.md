---
name: vantage-notifications-and-gating
description: Build @vantage/notifications: the decidePush gating matrix, quiet hours in each recipient's IANA timezone, the ACTIVE/ECO presence lease with atomic compare-and-swap, the digest queue and 07:30 morning briefing, and Expo push / email dispatch with retries. Use whenever touching push, digests, quiet hours, sync cadence, shadow mode, or delivery overrides.
---
# Vantage Notifications and Gating

Protect executive attention: `P0_CRITICAL` emergencies break through 24/7, while routine high/medium updates respect local nocturnal quiet hours and presence state.

**Current state (verified):** delivery gating exists today as the pure `computeNotificationScore` scorer (`packages/ai/src/scoring/notification-scorer.ts`) with per-user sensitivity profiles (`QUIET_EXECUTIVE` 82/3 pushes-wk, `BALANCED_LEADER` 68/5, `HANDS_ON_FOUNDER` 50/12, `CUSTOM`), a weekly push budget enforced in SQL (`countImmediatePushesThisWeekSql`), and a top-7 morning briefing read (`get-briefing-summary.ts`). The quiet-hours matrix, presence lease, `ACTIVE`/`ECO` cadence, scheduled 07:30 digest, Expo/Resend dispatch, and delivery overrides below are the designed target — build them against that scorer; do not assume they already run.

## When to Use

- Working on notification gating (`decidePush`), morning briefing assembly, or push/email delivery workers
- Managing organization `ACTIVE` / `ECO` sync states and `lastActiveAt` heartbeats
- Implementing per-rule delivery mode overrides or alert-budget tracking

## Steps

### 1. Keep `decidePush(priority, ctx)` a Pure Function

Implement `decidePush` with zero I/O so every branch is deterministically unit-testable:

| Recipient Context | `P0_CRITICAL` (or `hardRule` override) | `P1_HIGH` | `P2_MEDIUM` | `P3_LOW` / `P4_NOISE` |
| :--- | :---: | :---: | :---: | :---: |
| **Nocturnal Quiet Hours** (`22:00`–`06:59` recipient local time) | `SEND_NOW` | `DIGEST` | `DIGEST` | `SILENT` |
| **Daytime — User Active** (presence lease < 45 mins) | `SEND_NOW` | `SEND_NOW` | `SEND_NOW` | `SILENT` |
| **Daytime — User Inactive** (presence lease >= 45 mins) | `SEND_NOW` | `SEND_NOW` | `BATCH_15M` | `SILENT` |

### 2. Evaluate Quiet Hours in the Recipient's IANA Timezone

Compute local hours strictly using `Intl.DateTimeFormat` with each recipient's configured IANA timezone (e.g., `Asia/Kolkata`, `America/New_York`). Never use server-local time or static UTC offsets. Schedule the Morning Executive Briefing delivery for `07:30` in the recipient's local timezone.

### 3. Manage the Presence Lease & Adaptive Sync Cadence (`ACTIVE` vs. `ECO`)

- **`ACTIVE` State:** 2-minute polling cadence while any organization admin or executive has interacted within a 45-minute sliding window.
- **`ECO` State:** 2-to-3-hour polling cadence during organization-wide inactivity, transitioning back to `ACTIVE` immediately upon user session activity.
- Apply adaptive polling cadence only to polled connectors; Slack and webhooks remain event-driven 24/7.
- Use atomic PostgreSQL compare-and-swap updates (`UPDATE organizations SET sync_state = $1, last_active_at = $2 WHERE id = $3 AND sync_state = $4`) so concurrent heartbeats never corrupt state.

### 4. Cap the 07:30 Morning Briefing

Queue `DIGEST` signals in `user_digest_queue`. At 07:30 local time, surface at most the **top 7 highest-priority signals** ranked deterministically so the briefing can be read in under 60 seconds, collapsing any additional `P2_MEDIUM` items into a `"View N additional updates in feed"` footer.

### 5. Support Per-Rule Delivery Mode Overrides

Allow users to configure rule delivery as `immediate` (default daytime push, quiet-hours digest), `daily_digest` (07:30 digest only), or `immediate_override_quiet_hours` (sets `ctx.hardRule = true` for 24/7 push). Render a visible caution badge whenever quiet-hours override is enabled and allow one-click reversal.

### 6. Ensure Idempotent, Retryable Dispatch

- Dispatch pushes via Expo (APNs/FCM) and email briefings via Resend using an idempotency key per `(signal_id, recipient_user_id, channel)`.
- Retry transient gateway failures with exponential backoff and log delivery status; never drop failed notifications silently.
- When `shadow_mode: true` is active for a pilot organization, run full ingestion and triage but suppress all outbound push/email dispatch calls.

## Gotchas

- `P0_CRITICAL` bypasses quiet hours and presence leases 24/7—never hold a `P0_CRITICAL` alert for the morning digest.
- Never apply `ECO` throttling to incoming webhook routes.
