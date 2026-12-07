import type { Database } from "./client";
import { getDb } from "./client";
import {
  lockUser,
  setTenantRole,
  setTenantSession,
  setUserSession,
  type TenantContext,
} from "./sql-helpers";

export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export type { TenantContext };

/** Callback executed inside the tenant-scoped transaction. */
type TenantWork<T> = (tx: Tx) => Promise<T>;

/**
 * The two accepted call signatures as a tuple union. `length` is the discriminant, so deciding on it
 * tells the compiler which position holds the context and which holds the work, and the
 * implementation needs no assertions to say so.
 */
type WithTenantArgs<T> =
  | [ctx: TenantContext, work: TenantWork<T>]
  | [db: Database, ctx: TenantContext, work: TenantWork<T>];

/**
 * Executes a callback within a transactional scope with tenant session variables set.
 *
 * Uses transaction-local `set_config` parameters (`is_local = true`) so settings automatically
 * reset when the transaction commits or rolls back, preventing cross-tenant leakage on pooled connections.
 *
 * @param args - `[ctx, work]`, or `[db, ctx, work]` to run against an explicit database handle.
 * @returns Result produced by the callback function.
 */
export async function withTenant<T>(...args: WithTenantArgs<T>): Promise<T> {
  const [dbInstance, ctx, work] =
    args.length === 2 ? [getDb(), args[0], args[1]] : [args[0], args[1], args[2]];

  return dbInstance.transaction(async (tx) => {
    await tx.execute(setTenantSession(ctx));
    await tx.execute(setTenantRole());
    return work(tx);
  });
}

/** Session context for rows a viewer owns personally, with no workspace involved. */
export interface UserContext {
  userId: string;
  role?: string | undefined;
}

/**
 * Executes a callback as the non-bypassing application role with only the viewer's identity set.
 *
 * This is how one user's personal state over global records gets read and written: the policy on
 * those tables compares the row's owner to `app.user_id`, so the database — not the caller's
 * `userId` argument — decides which rows the statement can touch. A viewer with no active
 * workspace is still fully scoped.
 *
 * @param dbInstance - Database handle to open the transaction on.
 * @param ctx - Authenticated viewer.
 * @param work - Callback receiving the scoped transaction.
 * @returns Result produced by the callback.
 */
export async function withUser<T>(
  dbInstance: Database,
  ctx: UserContext,
  work: TenantWork<T>,
  config?: Parameters<Database["transaction"]>[1],
): Promise<T> {
  return dbInstance.transaction(async (tx) => {
    await tx.execute(setUserSession(ctx));
    await tx.execute(setTenantRole());
    return work(tx);
  }, config);
}

export function withUserWrite<T>(dbInstance: Database, userId: string, work: TenantWork<T>) {
  return withUser(dbInstance, { userId }, async (tx) => {
    await tx.execute(lockUser(userId));
    return work(tx);
  });
}

export function withUserSnapshot<T>(dbInstance: Database, ctx: UserContext, work: TenantWork<T>) {
  return withUser(dbInstance, ctx, work, {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}
