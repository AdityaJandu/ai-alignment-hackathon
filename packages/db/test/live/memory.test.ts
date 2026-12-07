import { createMemoryUseCases, type StoredMemory } from "@persona-os/core";
import { eq, sql } from "drizzle-orm";
import { afterAll, expect, it } from "vitest";
import { createDb } from "../../src/client";
import { createMemoryStore, eligibleMemoryQuery } from "../../src/memory/store";
import { user } from "../../src/schema/auth";
import { memories, projectScopes } from "../../src/schema/memory";
import { personas } from "../../src/schema/persona";
import { withUser, withUserWrite } from "../../src/tenant";

const url = process.env.DATABASE_URL;
const direct = process.env.DIRECT_DATABASE_URL;
if (!url || !direct)
  throw new Error("DATABASE_URL and DIRECT_DATABASE_URL are required for live memory tests");
const db = createDb(url);
const admin = createDb(direct);
afterAll(() => Promise.all([db.$client.end(), admin.$client.end()]));

const now = new Date("2026-02-01T00:00:00Z");
const createdAt = new Date("2026-01-01T00:00:00Z");
const memory = createMemoryUseCases({ store: createMemoryStore(db), now: () => now });
const browser = (userId: string) => ({ kind: "browser", userId }) as const;
const connection = (userId: string) =>
  ({
    kind: "connection",
    userId,
    connectionId: "test",
    scopes: ["memory:read", "persona:read"],
  }) as const;

async function withOwners(work: (alice: string, bob: string) => Promise<void>) {
  const alice = crypto.randomUUID();
  const bob = crypto.randomUUID();
  await admin
    .insert(user)
    .values([alice, bob].map((id) => ({ id, name: "Memory test", email: `${id}@example.test` })));
  try {
    await admin.insert(personas).values([alice, bob].map((userId) => ({ userId, createdAt })));
    await work(alice, bob);
  } finally {
    await admin.delete(user).where(sql`${user.id} IN (${alice}, ${bob})`);
  }
}

function row(userId: string, changes?: Partial<StoredMemory>): typeof memories.$inferInsert {
  return {
    id: crypto.randomUUID(),
    userId,
    text: "Approved context for this test.",
    kind: "semantic",
    source: "user",
    projectId: null,
    task: null,
    confidence: "high",
    sensitivity: "standard",
    createdAt,
    approvedAt: createdAt,
    expiresAt: null,
    supersededBy: null,
    policyVersion: "local-1",
    ...changes,
  };
}

it("forces RLS and denies reads in an actorless app transaction", async () => {
  await withOwners(async (alice) => {
    await admin
      .insert(projectScopes)
      .values({ userId: alice, id: crypto.randomUUID(), label: "Owned project" });
    await admin.insert(memories).values(row(alice));

    await withUser(db, { userId: "" }, async (tx) => {
      const flags = await tx.execute(sql`
        select relname, relrowsecurity, relforcerowsecurity from pg_class
        where oid in ('public.memories'::regclass, 'public.project_scopes'::regclass) order by relname
      `);
      expect(flags.rows).toEqual([
        { relname: "memories", relrowsecurity: true, relforcerowsecurity: true },
        { relname: "project_scopes", relrowsecurity: true, relforcerowsecurity: true },
      ]);
      expect(await tx.select().from(memories)).toEqual([]);
      expect(await tx.select().from(projectScopes)).toEqual([]);
    });
  });
});

it("blocks cross-owner reads, writes, project references and supersession links", async () => {
  await withOwners(async (alice, bob) => {
    const projectId = crypto.randomUUID();
    const record = row(alice, { projectId });
    await memory.createProject(browser(alice), { id: projectId, label: "Owned project" });
    await admin.insert(memories).values(record);

    await expect(
      memory.contextMemory(connection(bob), { task: "general", projectId }),
    ).rejects.toMatchObject({ kind: "FORBIDDEN" });
    await expect(memory.detail(browser(bob), { id: record.id })).rejects.toMatchObject({
      kind: "NOT_FOUND",
    });
    await withUser(db, { userId: bob }, async (tx) => {
      expect(await tx.select().from(memories).where(eq(memories.id, record.id))).toEqual([]);
      expect(
        await tx
          .update(memories)
          .set({ approvedAt: now })
          .where(eq(memories.id, record.id))
          .returning(),
      ).toEqual([]);
      expect(
        await tx.delete(projectScopes).where(eq(projectScopes.id, projectId)).returning(),
      ).toEqual([]);
    });

    await expect(
      withUser(db, { userId: bob }, (tx) => tx.insert(memories).values(row(alice))),
    ).rejects.toMatchObject({ cause: { code: "42501" } });
    await expect(
      withUser(db, { userId: bob }, (tx) => tx.insert(memories).values(row(bob, { projectId }))),
    ).rejects.toMatchObject({ cause: { code: "23503" } });
    await expect(
      withUser(db, { userId: bob }, (tx) =>
        tx.insert(memories).values(row(bob, { supersededBy: record.id })),
      ),
    ).rejects.toMatchObject({ cause: { code: "23503" } });
  });
});

it("filters eligibility in SQL and deletes memories with their exact project", async () => {
  await withOwners(async (alice, bob) => {
    const projectId = crypto.randomUUID();
    const siblingId = crypto.randomUUID();
    await admin.insert(projectScopes).values([
      { userId: alice, id: projectId, label: "Target" },
      { userId: alice, id: siblingId, label: "Sibling" },
      { userId: bob, id: projectId, label: "Other owner" },
    ]);
    const eligible = row(alice, {
      projectId,
      text: "Use the project's CSV fixtures.",
      task: "coding",
    });
    const pending = row(alice, { projectId, approvedAt: null, text: "Pending note." });
    await admin
      .insert(memories)
      .values([
        eligible,
        pending,
        row(alice, { projectId, expiresAt: now }),
        row(alice, { projectId, supersededBy: pending.id }),
        row(alice, { projectId, sensitivity: "restricted" }),
        row(alice, { projectId, task: "review" }),
        row(alice, { projectId: siblingId }),
        row(alice),
        row(bob, { projectId }),
      ]);

    await expect(
      withUser(db, { userId: alice }, (tx) =>
        eligibleMemoryQuery(tx, alice, { projectId, task: "coding", asOf: now }),
      ),
    ).resolves.toEqual([
      {
        id: eligible.id,
        text: eligible.text,
        task: "coding",
        confidence: "high",
        createdAt,
      },
    ]);
    await expect(
      memory.contextMemory(connection(alice), { task: "coding", projectId }),
    ).resolves.toEqual([eligible.text]);
    await memory.deleteProject(browser(alice), { id: projectId });
    await expect(memory.detail(browser(alice), { id: eligible.id })).rejects.toMatchObject({
      kind: "NOT_FOUND",
    });
    expect(
      (await memory.list(browser(alice))).records.map((item) => item.projectId).sort(),
    ).toEqual([siblingId, null]);
    expect((await memory.list(browser(bob))).records).toHaveLength(1);
  });
});

it("keeps deletion final when a review races it and removes corrections on profile erasure", async () => {
  await withOwners(async (alice) => {
    const actor = browser(alice);
    const original = row(alice, { approvedAt: null, createdAt: new Date("2026-01-31T00:00:00Z") });
    await admin.insert(memories).values(original);

    const [approval, deletion] = await Promise.allSettled([
      memory.approve(actor, { id: original.id, consent: true }),
      memory.delete(actor, { id: original.id }),
    ]);
    expect(deletion.status).toBe("fulfilled");
    if (approval.status === "rejected")
      expect(approval.reason).toMatchObject({ kind: "NOT_FOUND" });
    await expect(memory.contextMemory(connection(alice), { task: "general" })).resolves.toEqual([]);

    const prior = row(alice);
    const replacementId = crypto.randomUUID();
    await admin.insert(memories).values(prior);
    await memory.correct(actor, {
      id: prior.id,
      replacementId,
      text: "Corrected user note.",
      kind: "semantic",
      task: null,
      confidence: "high",
      expiresAt: null,
      consent: true,
    });
    await memory.delete(actor, { id: replacementId });
    await expect(memory.detail(actor, { id: prior.id })).rejects.toMatchObject({
      kind: "NOT_FOUND",
    });

    const projectId = crypto.randomUUID();
    await memory.createProject(actor, { id: projectId, label: "Erase test" });
    await admin.insert(memories).values(row(alice, { projectId }));
    await withUserWrite(db, alice, async (tx) => {
      await tx.delete(personas).where(eq(personas.userId, alice));
    });
    await expect(memory.list(actor)).resolves.toEqual({ records: [], projects: [] });
  });
});

it("records Precision@3 and warm retrieval latency on a labeled synthetic corpus", async () => {
  await withOwners(async (alice, bob) => {
    const projectId = crypto.randomUUID();
    await admin
      .insert(projectScopes)
      .values({ userId: alice, id: projectId, label: "Search benchmark" });
    const relevant = new Set([
      "Postgres indexes the search column.",
      "Use deterministic query fixtures.",
      "The search job paginates results.",
    ]);
    await admin
      .insert(memories)
      .values([
        ...Array.from(relevant, (text) => row(alice, { projectId, task: "coding", text })),
        row(alice, { projectId, text: "The design review is Friday." }),
        row(alice, { projectId, task: "review", text: "Review the architecture notes." }),
        ...Array.from({ length: 200 }, () => row(bob)),
      ]);
    const input = { projectId, task: "coding" } as const;
    const actor = connection(alice);
    await memory.contextMemory(actor, input);
    const durations: number[] = [];
    let precision = 0;
    for (let i = 0; i < 30; i++) {
      const started = performance.now();
      const results = await memory.contextMemory(actor, input);
      durations.push(performance.now() - started);
      precision += results.filter((text) => relevant.has(text)).length / 3;
    }
    expect(precision / 30).toBe(1);
    durations.sort((a, b) => a - b);

    const plan = await withUser(db, { userId: alice }, async (tx) => {
      await tx.execute(sql`set local enable_seqscan = off`);
      return tx.execute<{ "QUERY PLAN": string }>(sql`
        explain ${eligibleMemoryQuery(tx, alice, { ...input, asOf: now })}
      `);
    });
    const access = plan.rows.map((line) => line["QUERY PLAN"]).join("\n");
    expect(access).toMatch(/Index (?:Scan|Only Scan) using memories_(?:context|owner_project)_idx/);
    process.stdout.write(
      `Memory Precision@3 1.00, p50 ${durations[14]?.toFixed(2)} ms, p95 ${durations[28]?.toFixed(2)} ms (30 warm requests)\n`,
    );
  });
});
