import { createPersonaUseCases } from "@persona-os/core";
import * as database from "@persona-os/db";
import { expect, it } from "vitest";

import { testUser } from "./fixtures";

const complete = {
  commandId: "version-one",
  learning: true,
  preferences: { global: {}, coding: {} },
};

it("stores immutable versions, serializes competing writes and keeps another owner's data isolated", async () => {
  expect(database).toHaveProperty("createPersonaStore");
  const service = createPersonaUseCases({
    store: database.createPersonaStore(database.db),
    now: () => new Date(),
  });
  const [alice, bob] = await Promise.all([testUser(), testUser()]);
  expect(await service.active(bob)).toBeNull();
  expect(
    (await Promise.all([service.complete(alice, complete), service.complete(alice, complete)])).map(
      (version) => version.version,
    ),
  ).toEqual([1, 1]);
  const first = {
    commandId: "version-two",
    expectedVersion: 1,
    patch: { global: { tone: "warm" as const } },
  };
  const results = await Promise.allSettled([
    service.update(alice, first),
    service.update(alice, { ...first, commandId: "another-edit" }),
  ]);
  expect(results.filter((item) => item.status === "fulfilled")).toHaveLength(1);
  expect(results).toContainEqual(
    expect.objectContaining({
      status: "rejected",
      reason: expect.objectContaining({ kind: "CONFLICT" }),
    }),
  );
  expect(await service.active(bob)).toBeNull();
  expect(
    await database.withUser(database.db, bob, (tx) => tx.select().from(database.personaVersions)),
  ).toEqual([]);
  expect(
    await database.withUser(database.db, { userId: "" }, (tx) =>
      tx.select().from(database.personaVersions),
    ),
  ).toEqual([]);
  await expect(
    database.withUser(database.db, alice, (tx) =>
      tx.update(database.personaVersions).set({ learning: false }),
    ),
  ).rejects.toMatchObject({ cause: { code: "42501" } });
  expect(await service.history(alice)).toMatchObject([{ version: 2 }, { version: 1 }]);
});

it("settles feedback and the new version atomically and hides proposals from a second user", async () => {
  expect(database).toHaveProperty("createPersonaStore");
  const service = createPersonaUseCases({
    store: database.createPersonaStore(database.db),
    now: () => new Date(),
  });
  const [alice, bob] = await Promise.all([testUser(), testUser()]);
  await service.complete(alice, complete);
  await service.complete(bob, complete);
  const proposal = {
    submissionId: "proposal-01",
    intent: "preference" as const,
    patch: { global: { tone: "warm" as const } },
  };
  await service.submitFeedback(alice, proposal);
  await expect(
    service.submitFeedback(alice, { ...proposal, patch: { global: { tone: "direct" } } }),
  ).rejects.toMatchObject({ kind: "CONFLICT" });
  const review = { proposalId: proposal.submissionId, expectedVersion: 1 };
  await expect(service.approve(bob, review)).rejects.toMatchObject({ kind: "NOT_FOUND" });
  expect(await service.proposals(bob)).toEqual([]);
  expect(
    (await Promise.all([service.approve(alice, review), service.approve(alice, review)])).map(
      (version) => version.version,
    ),
  ).toEqual([2, 2]);
  expect(await service.proposals(alice)).toMatchObject([{ status: "approved", appliedVersion: 2 }]);
  await service.erase(alice);
  expect(await service.active(alice)).toBeNull();
  expect(await service.proposals(alice)).toEqual([]);
  expect((await service.active(bob))?.version).toBe(1);
});
