---
name: vantage-db-and-tenant-rls
description: Complete database, schema, and PostgreSQL authority for Persona OS: Drizzle ORM schemas, Neon connection pooling vs direct migration endpoints, forced Row-Level Security (RLS) with withTenant(), composite indexing on (organization_id, ...), idempotent canonical upserts, canonical_deal_stage_history audits, and zero-float currency math.
---
# Persona OS Database, Neon Postgres & Tenant RLS Architecture

Complete, authoritative guide for Drizzle ORM schemas, migrations, PostgreSQL Row-Level Security (RLS), Neon Serverless connection management, and high-performance querying in `@persona-os/db` and `@persona-os/core`.

## When to Use

- Creating or modifying Drizzle ORM schemas in `packages/db/src/schema/*`
- Generating or applying database migrations via Drizzle Kit (`db:generate`, `db:migrate`)
- Configuring Neon connections (`DATABASE_URL` pooled vs `DIRECT_DATABASE_URL` direct DDL)
- Enforcing multi-tenant isolation via `withTenant(db, ctx, tx)` and `FORCE ROW LEVEL SECURITY`
- Writing database queries, composite indexes, aggregations, or bulk inserts in `@persona-os/core`
- Persisting normalized canonical records with SHA-256 deduplication and `canonical_deal_stage_history` audits

---

## 1. Neon Serverless Postgres Connection Architecture

Neon provides two distinct connection endpoints configured via environment variables:

1. **Pooled Connection (`DATABASE_URL`, `-pooler` domain):**
   - Routes through PgBouncer in transaction pooling mode.
   - Used by `apps/server`, `apps/web` (Next.js SSR), and background ingestion workers to support high concurrency serverless connections without exhausting PostgreSQL connection limits.
2. **Direct Connection (`DIRECT_DATABASE_URL`, non-pooler domain):**
   - Direct connection to the Postgres compute node.
   - **Mandatory for DDL migrations:** PgBouncer transaction pooling mode breaks migration advisory locks. Always run migrations against `DIRECT_DATABASE_URL`. The migrate script (`packages/db/src/migrate.ts`) resolves `DIRECT_DATABASE_URL`, then `DATABASE_URL_UNPOOLED`, then `DATABASE_URL`.

### Drizzle Migration Workflow (`packages/db`)

```bash
# 1. Generate SQL migration after editing schema files
pnpm --filter @persona-os/db db:generate

# 2. Apply pending migrations to the active database (root script; uses DIRECT_DATABASE_URL)
pnpm db:migrate
```

### Connection Resilience & Scale-to-Zero

- `@neondatabase/serverless` connection driver automatically handles compute wake-ups from scale-to-zero.
- In long-running background workers (the webhook outbox worker, the market worker, sync jobs), wrap database transactions in retry helpers to cleanly handle transient cold-start resumes.

---

## 2. Multi-Tenant Row-Level Security (RLS)

### Execute Every Tenant Query Inside `withTenant`

All tenant-scoped reads and writes MUST execute inside `withTenant(db, ctx, async (tx) => ...)` from `packages/db/src/tenant.ts`:

```typescript
import { withTenant, signals, visibleTo } from "@persona-os/db";
import { and, eq } from "drizzle-orm";

return withTenant(db, { organizationId, userId, role }, async (tx) => {
  return tx
    .select(signalCacheColumns)
    .from(signals)
    .where(and(eq(signals.organizationId, organizationId), visibleTo(user)));
});
```

**How it works:** `withTenant` runs within an interactive transaction and sets transaction-scoped session variables (`set_config('app.current_organization_id', ...)` and `set_config('app.organization_id', ...)` via `setTenantSession` in `packages/db/src/sql-helpers.ts`), plus `app.user_id` and `app.user_role` for the visibility filters, and assumes `SET LOCAL ROLE "app_user"` — the non-BYPASSRLS role every tenant policy is written `TO`.

### Enforce `FORCE ROW LEVEL SECURITY` on All Tenant Tables

When adding any table containing tenant data in `packages/db/src/schema/*`:

1. **Foreign Key Cascade:**
   ```typescript
   organizationId: text("organization_id")
     .notNull()
     .references(() => organizations.id, { onDelete: "cascade" }),
   ```
2. **Enable & Force RLS in Migrations:**
   ```sql
   ALTER TABLE "signals" ENABLE ROW LEVEL SECURITY;
   ALTER TABLE "signals" FORCE ROW LEVEL SECURITY;
   CREATE POLICY "tenant_isolation" ON "signals"
     TO app_user
     FOR ALL
     USING (organization_id = NULLIF(current_setting('app.current_organization_id', true), ''))
     WITH CHECK (organization_id = NULLIF(current_setting('app.current_organization_id', true), ''));
   ```
   `FORCE ROW LEVEL SECURITY` ensures table owners and administrative roles also pass through the policy, guaranteeing fail-closed isolation. (The connection role owns the tables and holds `BYPASSRLS`, which is exactly why `FORCE` plus the `app_user` role assumption matters.)

### Intra-Tenant Role Filtering with `visibleTo(user)`

When querying `signals` for feeds or briefings, always include `visibleTo(user)` from `packages/db/src/filters/visibility.ts`:
- Ensures `confidential` and `restricted` executive signals are inaccessible to non-executive users even within the same tenant.

---

## 3. High-Performance Indexing & Query Guidelines

### Composite Indexes: Leading with `organization_id`

Because RLS filters every query by `organization_id`, all indexes on tenant tables must lead with `organization_id`:

1. **Canonical Records:** `(organization_id, source, external_id)` &rarr; enables $O(1)$ upserts and deterministic joins.
2. **Signals Stream:** `(organization_id, priority_tier, occurred_at)` &rarr; powers feed filtering and executive briefings.
3. **Foreign Keys:** Every foreign key column must be indexed to prevent full-table sequential scans during relational joins and cascade deletions.

### Lock-Safe Production Migrations

- Add new columns as `nullable` or with a constant `default` to prevent table rewrites.
- Avoid exclusive table locks on large production tenant tables (`canonical_*`, `signals`).
- Use batch operations (`chunkSize: 100`) for data backfills rather than single unbounded transactions.

---

## 4. Idempotent Canonical Upserts & `canonical_deal_stage_history`

When persisting records in `packages/core/src/use-cases/integrations/persist-record.ts`:

1. **SHA-256 Deduplication:** Compare incoming deterministic `rawHash` against the stored `rawHash` on `(organization_id, source, external_id)`. If identical, skip writing to avoid unnecessary I/O.
2. **Append-Only Deal Audits:** Whenever an update to `canonical_deals` changes `stage`, `amountMinor`, or `closeDate`, insert an append-only audit record into `canonical_deal_stage_history` (the `dealStageHistory` Drizzle table, INSERT/SELECT-only for `app_user` — UPDATE and DELETE are denied and asserted by the live RLS test):
   ```typescript
   await tx.insert(dealStageHistory).values({
     organizationId,
     dealExternalId: deal.externalId,
     previousStageId,
     stageId: deal.stageId,
     stageName: deal.stageName,
     previousAmountMinor,
     amountMinor: deal.amountMinor,
     currency: deal.currency,
     previousCloseDate,
     closeDate: deal.closeDate,
   });
   ```

---

## 5. Zero-Floats Currency Math (`MoneyMinor`)

- Never use floating-point types (`real`, `doublePrecision`, `numeric` cast to `number`) for financial data.
- Always use `bigint("amount_minor", { mode: "bigint" })` representing integer minor units (e.g. cents/paise).
- Always pair with an ISO 4217 currency code column: `text("currency")`, as in every existing canonical table.

---

## Gotchas

- **Better Auth Boundary:** Persona OS uses Better Auth (`packages/auth`), NOT Supabase Auth.
- **Root `db` Instance Prohibition:** Never call `db.select()`, `db.insert()`, or `db.update()` directly on tenant tables outside `withTenant`.
- **Test Integrity:** Every schema addition must have corresponding schema and migration assertion tests in `packages/db/test/`.
