---
name: vantage-compliance-and-audit
description: Implement compliance operations for Persona OS: append-only audit_logs, right-to-erasure cascade with crypto-shredding, tiered retention purge, vendor subprocessor ledger, secret-safe logging, and claims discipline for customer-facing text. Use whenever touching audit logs, erasure, retention, database role privileges, logging config, or product/marketing copy.
---
# Persona OS Compliance and Audit

Maintain Persona OS's defensive privacy, auditability, and claims posture. Describe privacy controls accurately as engineering safeguards, never as a formal legal certification.

## When to Use

- Creating or modifying `audit_logs`, data erasure workflows, retention cron jobs, or database role grants
- Configuring Pino loggers, Sentry error reporting, or request tracing
- Writing UI copy, documentation, or onboarding explanations
- Onboarding a new external API, model provider, or subprocessor

## Steps

### 1. Append-Only Audit Log (`audit_logs`)

No `audit_logs` table exists yet — treat the rules below as the spec to follow when it is built, and never claim audit logging exists before it does.

- Grant the runtime `app_user` role only `INSERT` and `SELECT` on `audit_logs`, and explicitly revoke `UPDATE` and `DELETE` in the SQL migration.
- Write an `audit_logs` entry inside the same database transaction whenever any of these actions occur: OAuth connection creation/disconnection, member role changes, alert threshold edits (`organization_settings`), data erasure requests, or credential changes.

### 2. Right-to-Erasure Cascade

Implement the erasure workflow in `packages/core/src/use-cases/erasure-cascade.ts` (planned; the only erasure primitive implemented today is `scrubOrganizationOutboxPayloads`, which blanks an organization's `webhook_outbox` payloads):

1. Delete derived canonical (`canonical_*`) and signal (`signals`, `signal_feedback`) records associated with the data subject inside `withTenant`.
2. Blank or crypto-shred raw landed payloads so zero personal data remains recoverable.
3. Purge matching keys from Upstash Redis (including the Gong transcript cache), and trigger record deletion in Nango for that subject.
4. Write an immutable `audit_logs` record recording the completed erasure.

### 3. Tiered Data Retention Purge

Implemented today: the outbox worker purges completed `webhook_outbox` rows by organization plan on every drain — 90/30/14/3 days for ENTERPRISE/GROWTH/STARTER/FREE via `purgeCompletedWebhookOutboxSql`. The broader nightly job below is the planned design.

Run a scheduled nightly cleanup job that purges raw landed payloads older than 90 days (or the tenant's configured window), retains canonical and signal summaries per customer policy, and enforces `max_retention_days` from `source_registry` on external market events.

### 4. Secret-Safe Logging & Error Telemetry

The current convention is the Fastify structured logger with `traceId` (plus `logTRPCError` fields: `traceId`, `path`, `userId`, `organizationId`, `code`). No Pino `redact` config or Sentry exists yet; the rules below apply when either is added.

- Configure Pino `redact` paths to mask authorization headers, cookies, session tokens, Nango keys, and webhook bodies.
- Scrub request headers and body payloads in error reporting hooks before transmission.
- Log correlation identifiers (`traceId`, `organizationId`, `externalId`) rather than raw customer text or payloads.

### 5. Subprocessor & Vendor Governance

Maintain `docs/compliance/vendor-subprocessors.md` (planned; not yet created) listing Nango, Neon, Upstash, LLM providers, and market-data vendors along with their SOC 2 Type II status and Zero Data Retention (ZDR) agreement status. Every LLM provider used in production must have Zero Data Retention and no-training terms active.

### 6. Customer-Facing Claims Discipline

- **Never write unmeasured or exaggerated claims:** Do not use phrases like `"zero hallucination"`, `"99% of noise filtered"`, `"saves 45 minutes a day"`, or `"before it hits the news"` (for statutory filings).
- **Use verifiable factual statements:** Write `"every alert links to its source record"`, `"statutory filings display exact reporting lag"`, and cite only measured precision and recall numbers from completed backtests.
- **Company-level framing:** Always position Persona OS as a business-risk early-warning service for company leaders—never as employee surveillance or individual productivity tracking.

## Gotchas

- An erasure workflow that deletes PostgreSQL rows but leaves cached transcripts in Redis or synced records in Nango is incomplete.
- Never write to `audit_logs` outside the primary action's transaction where a failure could leave an action unaudited.
