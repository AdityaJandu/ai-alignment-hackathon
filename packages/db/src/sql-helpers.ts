import { type SQL, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

/**
 * Single Authoritative SQL Helpers Module.
 * Direct `sql` template expressions are strictly quarantined here to prevent
 * SQL injection vulnerabilities and enforce compile-time type safety.
 */

/** `excluded.<column>` for ON CONFLICT DO UPDATE upsert clauses. */
export const excluded = (column: AnyPgColumn): SQL => sql`excluded.${sql.identifier(column.name)}`;

/** `a IS DISTINCT FROM b` - prevents rewriting identical rows in upserts. */
export const distinctFrom = (column: AnyPgColumn, other: SQL): SQL =>
  sql`${column} is distinct from ${other}`;

/** Atomic counter increment `col + n` without read-modify-write races. */
export const increment = (column: AnyPgColumn, by: number): SQL => sql`${column} + ${by}`;

/** Returns true only for freshly inserted rows in an upsert RETURNING clause. */
export const wasInserted: SQL<boolean> = sql<boolean>`(xmax = 0)`;

/** Aggregates count as standard 32-bit integer rather than BigInt string. */
export const rowCount: SQL<number> = sql<number>`count(*)::integer`;

/** Typed Postgres ANY() membership check: `value = ANY(column)` */
export const arrayContains = (column: AnyPgColumn, value: string): SQL<boolean> =>
  sql`${value} = ANY(${column})`;

/**
 * Case-insensitive, whitespace-trimmed equality predicate: `lower(trim(column)) = lower(trim(value))`
 */
export const eqLowerTrim = (column: AnyPgColumn, value: string): SQL<boolean> =>
  sql<boolean>`lower(trim(${column})) = ${value.trim().toLowerCase()}`;

/** Empty text array literal for DDL defaults */
export const emptyTextArray: SQL = sql`'{}'::text[]`;

/** Default authorized executive roles array literal */
export const defaultRolesArray: SQL = sql`ARRAY['owner', 'admin']::text[]`;

/** JSONB top-level key existence operator `?` */
export const jsonbHasKey = (column: AnyPgColumn, key: string): SQL<boolean> =>
  sql`${column} ? ${key}`;

/**
 * Reads one top-level text field out of a JSONB document, as a SQL expression.
 */
export const jsonbText = (column: AnyPgColumn, key: string): SQL<string | null> =>
  sql<string | null>`(${column} ->> ${key})`;

/** Zero bigint default literal for DDL */
export const zeroBigInt: SQL = sql`0`;

/**
 * Tenant and actor context used to configure database session settings for RLS.
 */
export interface TenantContext {
  organizationId: string;
  userId?: string | undefined;
  role?: string | undefined;
}

export const DEFAULT_ROLE = "member";

export function normalizeRole(role: string | undefined): string {
  return role ?? DEFAULT_ROLE;
}

/**
 * Generates transaction-scoped PostgreSQL session configuration queries.
 */
export const setTenantSession = (ctx: TenantContext): SQL =>
  sql`SELECT
    set_config('app.current_organization_id', ${ctx.organizationId}, true),
    set_config('app.organization_id', ${ctx.organizationId}, true),
    set_config('app.user_id', ${ctx.userId ?? ""}, true),
    set_config('app.user_role', ${normalizeRole(ctx.role)}, true)`;

/**
 * Assumes the non-bypassing application role for the current transaction.
 */
export const setTenantRole = (): SQL => sql`SET LOCAL ROLE "app_user"`;

/**
 * Generates the transaction-scoped settings for work owned by a viewer personally.
 */
export const setUserSession = (ctx: {
  userId: string;
  role?: string | undefined;
}): SQL => sql`SELECT
    set_config('app.current_organization_id', '', true),
    set_config('app.organization_id', '', true),
    set_config('app.user_id', ${ctx.userId}, true),
    set_config('app.user_role', ${normalizeRole(ctx.role)}, true)`;

/**
 * Orders descending with null values placed last: `<column> DESC NULLS LAST`.
 */
export function descNullsLast(column: AnyPgColumn): SQL {
  return sql`${column} desc nulls last`;
}

/** SQL `true` literal for open RLS policies. */
export const sqlTrue: SQL = sql`true`;

/**
 * Introspection query returning current PostgreSQL role and organization setting.
 */
export const inspectSessionRoleAndOrgSql = (): SQL<{
  role_user: string;
  organization: string;
}> =>
  sql`SELECT current_user AS role_user,
             coalesce(current_setting('app.current_organization_id', true), '') AS organization`;

/**
 * PostgreSQL pg_trgm expression for GIN index on title.
 */
export const titleGinTrgmIndex = sql`"title" gin_trgm_ops`;

/**
 * PostgreSQL pg_trgm expression for GIN index on publisher_name.
 */
export const publisherGinTrgmIndex = sql`"publisher_name" gin_trgm_ops`;

export const positiveVersion = (column: AnyPgColumn): SQL => sql`${column} > 0`;

// Serialize owner writes even if onboarding has not created a parent row.
export const lockUser = (userId: string): SQL =>
  sql`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;

export const verifyConnectionSql = (input: { id: string; digest: string; audience: string }) =>
  sql<{ user_id: string; id: string; scopes: unknown }>`
    SELECT user_id, id, scopes FROM public.verify_persona_connection(${input.id}, ${input.digest}, ${input.audience})`;

export const eligibleMemoryIndex = (approvedAt: AnyPgColumn, supersededBy: AnyPgColumn): SQL =>
  sql`${approvedAt} IS NOT NULL AND ${supersededBy} IS NULL`;

export const preferExactTask = (column: AnyPgColumn, task: string): SQL =>
  sql`CASE WHEN ${column} = ${task} THEN 0 ELSE 1 END`;
