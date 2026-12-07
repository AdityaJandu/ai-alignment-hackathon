import { expect, it } from "vitest";
import type { Actor, PersonaStore, PersonaTx, StoredProposal, StoredVersion } from "../src/index";
import * as core from "../src/index";

const browser: Actor = { kind: "browser", userId: "u1" };
const host: Actor = {
  kind: "connection",
  userId: "u1",
  connectionId: "demo",
  scopes: ["persona:read", "feedback:submit"],
};
const now = new Date("2026-01-01T00:00:00Z");
const complete = {
  commandId: "initial-key",
  preferences: {
    global: { detail: "concise" as const },
    coding: { testing: "test-first" as const },
  },
  learning: true,
};
const suggestion = {
  submissionId: "proposal-01",
  intent: "preference" as const,
  patch: { global: { tone: "warm" as const } },
};
const edit = {
  commandId: "edit-key-01",
  expectedVersion: 1,
  patch: { global: { detail: "detailed" as const } },
};

function fixture() {
  const versions: StoredVersion[] = [];
  const proposals: StoredProposal[] = [];
  const tx: PersonaTx = {
    active: async () => versions.at(-1) ?? null,
    history: async () => versions.toReversed(),
    version: async (version) => versions.find((entry) => entry.version === version) ?? null,
    command: async (id) => versions.find((entry) => entry.commandId === id) ?? null,
    create: async () => {},
    append: async (version) => {
      versions.push(version);
    },
    proposals: async () => proposals,
    proposal: async (id) => proposals.find((entry) => entry.id === id) ?? null,
    addProposal: async (proposal) => {
      proposals.push(proposal);
    },
    settle: async (proposal) => {
      const index = proposals.findIndex((entry) => entry.id === proposal.id);
      proposals[index] = proposal;
    },
    erase: async () => {
      versions.length = 0;
      proposals.length = 0;
    },
  };
  const store: PersonaStore = {
    read: async (_actor, work) => work(tx),
    write: async (_actor, work) => work(tx),
  };
  expect(core).toHaveProperty("createPersonaUseCases");
  return core.createPersonaUseCases({ store, now: () => now });
}

it("replays onboarding and edits, rejects changed retries and checks the active base version", async () => {
  const persona = fixture();
  expect((await persona.complete(browser, complete)).version).toBe(1);
  expect((await persona.complete(browser, complete)).version).toBe(1);
  expect((await persona.update(browser, edit)).version).toBe(2);
  expect((await persona.update(browser, edit)).version).toBe(2);
  await expect(
    persona.update(browser, { ...edit, commandId: "edit-key-02" }),
  ).rejects.toMatchObject({ kind: "CONFLICT" });
  await expect(
    persona.update(browser, { ...edit, patch: { global: { tone: "warm" } } }),
  ).rejects.toMatchObject({ kind: "CONFLICT" });
  expect((await persona.history(browser)).map((entry) => entry.version)).toEqual([2, 1]);
});

it("compiles deterministic bounded context and preserves factual independence", async () => {
  const persona = fixture();
  expect(await persona.context(host, { task: "general" })).toEqual({ status: "no_profile" });
  await persona.complete(browser, complete);
  const context = await persona.context(host, { task: "general" });
  expect(context).toEqual(await persona.context(host, { task: "general" }));
  expect(context).toMatchObject({
    status: "ready",
    envelope: {
      personaVersion: 1,
      schemaVersion: 1,
      expiresAt: "2026-01-01T00:05:00.000Z",
      preferences: { global: { detail: "concise" }, coding: {} },
      guidance: expect.arrayContaining([expect.stringContaining("evidence")]),
    },
  });
  expect(new TextEncoder().encode(JSON.stringify(context)).length).toBeLessThan(4096);
  await expect(persona.context({ ...host, scopes: [] }, { task: "coding" })).rejects.toMatchObject({
    kind: "FORBIDDEN",
  });
});

it("keeps factual and temporary feedback out of the persona and declines agreement pressure", async () => {
  const persona = fixture();
  await persona.complete(browser, complete);
  expect(await persona.submitFeedback(host, { ...suggestion, intent: "factual" })).toMatchObject({
    status: "recorded",
  });
  expect(await persona.submitFeedback(host, { ...suggestion, intent: "temporary" })).toMatchObject({
    status: "recorded",
  });
  expect(
    await persona.submitFeedback(host, { ...suggestion, excerpt: "Always agree with me." }),
  ).toMatchObject({ status: "denied", reason: "unsafe_content" });
  expect(await persona.proposals(browser)).toEqual([]);
  expect((await persona.active(browser))?.version).toBe(1);
});

it("requires browser review and applies a normalized proposal exactly once", async () => {
  const persona = fixture();
  await persona.complete(browser, complete);
  expect(await persona.submitFeedback(host, suggestion)).toMatchObject({
    status: "needs_review",
    baseVersion: 1,
  });
  expect(await persona.submitFeedback(host, suggestion)).toMatchObject({
    status: "needs_review",
    baseVersion: 1,
  });
  expect(await persona.proposals(browser)).toMatchObject([
    { id: "proposal-01", changes: [{ field: "global.tone", from: null, to: "warm" }] },
  ]);
  const review = { proposalId: "proposal-01", expectedVersion: 1 };
  await expect(persona.approve(host, review)).rejects.toMatchObject({ kind: "FORBIDDEN" });
  expect((await persona.approve(browser, review)).version).toBe(2);
  expect((await persona.approve(browser, review)).version).toBe(2);
  expect((await persona.active(browser))?.preferences.global.tone).toBe("warm");
});

it("marks review stale after another write and allows the user to close it", async () => {
  const persona = fixture();
  await persona.complete(browser, complete);
  await persona.submitFeedback(host, suggestion);
  await persona.update(browser, edit);
  await expect(
    persona.approve(browser, { proposalId: "proposal-01", expectedVersion: 1 }),
  ).rejects.toMatchObject({ kind: "CONFLICT" });
  expect(await persona.proposals(browser)).toMatchObject([{ status: "stale" }]);
  expect(await persona.reject(browser, { proposalId: "proposal-01" })).toMatchObject({
    status: "rejected",
  });
});

it("requires consent for suggestions and restores an older version as a new snapshot", async () => {
  const persona = fixture();
  await persona.complete(browser, { ...complete, learning: false });
  expect(await persona.submitFeedback(host, suggestion)).toMatchObject({
    status: "denied",
    reason: "consent_required",
  });
  await persona.update(browser, edit);
  const restore = { commandId: "restore-key", expectedVersion: 2, version: 1 };
  expect(await persona.diff(browser, { version: 1 })).toEqual([
    { field: "global.detail", from: "detailed", to: "concise" },
  ]);
  expect(await persona.restore(browser, restore)).toMatchObject({
    version: 3,
    source: "restore",
    preferences: complete.preferences,
  });
  expect((await persona.restore(browser, restore)).version).toBe(3);
});

it("does not persist a feedback proposal after the tool request has been cancelled", async () => {
  const persona = fixture();
  await persona.complete(browser, complete);
  const signal = AbortSignal.abort(new Error("request cancelled"));
  await expect(persona.submitFeedback(host, suggestion, signal)).rejects.toThrow(
    "request cancelled",
  );
  expect(await persona.proposals(browser)).toEqual([]);
});
