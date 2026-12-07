import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const drizzleDir = new URL("../drizzle/", import.meta.url);

it("ships a single Neon-HTTP-safe migration with role bootstrap and forced RLS", () => {
  const raw: unknown = JSON.parse(readFileSync(new URL("meta/_journal.json", drizzleDir), "utf8"));
  if (
    typeof raw !== "object" ||
    raw === null ||
    !("entries" in raw) ||
    !Array.isArray(raw.entries)
  ) {
    throw new Error("Expected Drizzle journal with entries array");
  }

  expect(raw.entries).toHaveLength(1);
  const entry: unknown = raw.entries[0];
  if (
    typeof entry !== "object" ||
    entry === null ||
    !("tag" in entry) ||
    typeof entry.tag !== "string" ||
    !("breakpoints" in entry) ||
    entry.breakpoints !== true
  ) {
    throw new Error("Expected single migration entry with breakpoints enabled");
  }

  const sql = readFileSync(new URL(`${entry.tag}.sql`, drizzleDir), "utf8");
  const statements = sql.split("--> statement-breakpoint").map((chunk) => chunk.trim());
  expect(statements.length).toBeGreaterThan(1);
  for (const statement of statements) {
    expect(statement.length).toBeGreaterThan(0);
  }

  // Must bootstrap non-login roles for fresh Neon databases and guard optional persona_runtime grants.
  expect(sql).toContain("CREATE ROLE app_user NOLOGIN;");
  expect(sql).toContain("CREATE ROLE persona_credential_reader NOLOGIN;");
  expect(sql).toContain("IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'persona_runtime')");

  for (const table of [
    "personas",
    "persona_versions",
    "feedback_events",
    "mcp_connections",
    "evaluation_runs",
    "project_scopes",
    "memories",
  ]) {
    expect(sql).toContain(`'${table}'`);
  }
  expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
  expect(sql).toContain("FORCE ROW LEVEL SECURITY");
  expect(sql).toContain("CREATE FUNCTION public.verify_persona_connection");
});
