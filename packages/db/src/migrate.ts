/**
 * Database schema migration script.
 *
 * Runs outstanding SQL migrations from the `drizzle/` directory against PostgreSQL.
 * Prefers unpooled connection strings (`DIRECT_DATABASE_URL` or `DATABASE_URL_UNPOOLED`)
 * because connection pooling proxies (e.g. PgBouncer) do not support DDL locks.
 */

import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";

config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)), quiet: true });

const connectionString =
  process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL or DIRECT_DATABASE_URL must be defined before running migrations.");
}

const db = drizzle({ client: neon(connectionString) });
const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

console.log("Applying migrations...");
await migrate(db, { migrationsFolder });
console.log("Migrations applied successfully.");
