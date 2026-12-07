/**
 * Database client and schema package entrypoint.
 *
 * Exposes Drizzle database connection pools, table schemas, query operators,
 * and tenant-scoped transaction execution wrappers.
 */

export {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  lte,
  ne,
  or,
  type SQL,
} from "drizzle-orm";
export { nanoid } from "nanoid";
export * from "./client";
export * as schemas from "./schema";
export * from "./schema";
export * from "./sql-helpers";
export * from "./tenant";

import type { Database } from "./client";
import { type TenantContext, type Tx, withTenant } from "./tenant";

export type TenantRlsContext = TenantContext;

export async function withTenantRls<T>(
  ctx: TenantContext,
  fn: (tx: Tx) => Promise<T>,
  dbInstance?: Database,
): Promise<T> {
  return dbInstance ? withTenant(dbInstance, ctx, fn) : withTenant(ctx, fn);
}

export { createMemoryStore, memoryTransaction } from "./memory/store";
export { createConnectionStore } from "./persona/connections";
export { createEvaluationStore } from "./persona/evaluation";
export { createPersonaStore, personaTransaction } from "./persona/store";
