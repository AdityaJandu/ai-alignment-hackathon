import { neonConfig, Pool } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import ws from "ws";
import * as schema from "./schema";

if (!neonConfig.webSocketConstructor) {
  neonConfig.webSocketConstructor = ws;
}

export type Schema = typeof schema;
export type Database = NeonDatabase<Schema> & { $client: Pool };

/**
 * Initializes a new Drizzle ORM client connected via Neon WebSocket Pool.
 * Pool connection is required for interactive transactions (e.g. `withTenant`).
 *
 * @param connectionString - Postgres connection URI (defaults to process.env.DATABASE_URL).
 * @throws Error if connectionString is missing.
 * @returns Configured Drizzle database instance.
 */
export function createDb(connectionString?: string): Database {
  const url = connectionString ?? process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is required to initialize database connection");
  }
  const pool = new Pool({ connectionString: url });
  return drizzle({ client: pool, schema });
}

// Lazy-initialized default connection instance
let defaultDb: Database | null = null;

/**
 * Returns the singleton database client, creating it on first access.
 */
export function getDb(): Database {
  if (!defaultDb) {
    defaultDb = createDb();
  }
  return defaultDb;
}

/**
 * The Proxy below never reads its target, so no value needs to be a real `Database` until a member
 * is accessed. `Proxy`'s type nevertheless demands a target of the result type at construction, and
 * nothing is one before the pool exists. This states that construction-time gap; it verifies
 * nothing, which is why it is kept here rather than inlined at the call.
 */
function assertUnusedProxyTarget(value: object): asserts value is Database {}

const proxyTarget: object = {};
assertUnusedProxyTarget(proxyTarget);

/**
 * Proxied singleton database instance.
 * Automatically delegates operations to lazy-initialized `getDb()` on demand.
 *
 * `get` returns `unknown` instead of the `any` that `Reflect.get` would leak, so every member keeps
 * the type `Database` declares for it.
 */
export const db: Database = new Proxy(proxyTarget, {
  get(_target, prop): unknown {
    return Reflect.get(getDb(), prop);
  },
});

export async function closeDb(): Promise<void> {
  const dbInstance = defaultDb;
  defaultDb = null;
  await dbInstance?.$client.end();
}
