import { sql } from "drizzle-orm";
import { afterAll, expect, it } from "vitest";
import { createDb } from "../../src/client";
import { withUser } from "../../src/tenant";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for live PostgreSQL tests");
const db = createDb(url);
afterAll(() => db.$client.end());

const identity = sql<{ role: string; actor: string | null; bypass: boolean }>`
  SELECT current_user AS role, NULLIF(current_setting('app.user_id', true), '') AS actor,
         (SELECT rolbypassrls OR rolsuper FROM pg_roles WHERE rolname = current_user) AS bypass`;

it("scopes the runtime transaction and resets actor and role after commit and rollback", async () => {
  const baseline = (await db.execute(identity)).rows[0];
  expect(baseline?.role).toBeTruthy();
  expect(baseline?.role).not.toBe("app_user");
  const alice = await withUser(db, { userId: "alice" }, (tx) => tx.execute(identity));
  expect(alice.rows[0]).toEqual({ role: "app_user", actor: "alice", bypass: false });
  await expect(
    withUser(db, { userId: "bob" }, async (tx) => {
      expect((await tx.execute(identity)).rows[0]).toMatchObject({ actor: "bob" });
      throw new Error("rollback test");
    }),
  ).rejects.toThrow("rollback test");
  expect((await db.execute(identity)).rows[0]).toEqual({
    role: baseline?.role,
    actor: null,
    bypass: baseline?.bypass,
  });
});

it("denies scoped access to account credentials", async () => {
  await expect(
    withUser(db, { userId: "alice" }, (tx) => tx.execute(sql`SELECT password FROM public.account`)),
  ).rejects.toMatchObject({ cause: { code: "42501" } });
});

it("uses a repeatable read transaction for scoped profile and memory snapshots", async () => {
  const helpers = await import("../../src/tenant");
  expect(helpers).toHaveProperty("withUserSnapshot");
  await helpers.withUserSnapshot(db, { userId: "alice" }, async (tx) => {
    const result = await tx.execute(sql`SHOW transaction_isolation`);
    expect(result.rows[0]).toEqual({ transaction_isolation: "repeatable read" });
    expect((await tx.execute(identity)).rows[0]).toMatchObject({ actor: "alice", bypass: false });
  });
});
