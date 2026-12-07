import type { PersonaStore, PersonaTx, StoredProposal, StoredVersion } from "@persona-os/core";
import { patchSchema, preferencesSchema, SCHEMA_VERSION } from "@persona-os/shared";
import { and, desc, eq, isNull, or } from "drizzle-orm";
import type { Database } from "../client";
import { feedbackEvents, personas, personaVersions } from "../schema";
import { type Tx, withUser, withUserWrite } from "../tenant";

function version(row: typeof personaVersions.$inferSelect): StoredVersion {
  const preferences = preferencesSchema.safeParse(row.preferences);
  if (!preferences.success || row.schemaVersion !== SCHEMA_VERSION) {
    throw new Error("Unsupported stored persona version");
  }
  const { userId: _owner, ...value } = row;
  return {
    ...value,
    preferences: preferences.data,
    schemaVersion: SCHEMA_VERSION,
    createdAt: row.createdAt.toISOString(),
  };
}

function proposal(row: typeof feedbackEvents.$inferSelect): StoredProposal {
  const { userId: _owner, ...value } = row;
  return {
    ...value,
    patch: patchSchema.parse(row.patch),
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  };
}

export function personaTransaction(tx: Tx, userId: string): PersonaTx {
  const owner = eq(personaVersions.userId, userId);
  const feedbackOwner = eq(feedbackEvents.userId, userId);
  return {
    async active() {
      const [row] = await tx
        .select()
        .from(personaVersions)
        .where(owner)
        .orderBy(desc(personaVersions.version))
        .limit(1);
      return row ? version(row) : null;
    },
    async history() {
      return (
        await tx
          .select()
          .from(personaVersions)
          .where(owner)
          .orderBy(desc(personaVersions.version))
          .limit(50)
      ).map(version);
    },
    async version(number) {
      const [row] = await tx
        .select()
        .from(personaVersions)
        .where(and(owner, eq(personaVersions.version, number)))
        .limit(1);
      return row ? version(row) : null;
    },
    async command(id) {
      const [row] = await tx
        .select()
        .from(personaVersions)
        .where(and(owner, eq(personaVersions.commandId, id)))
        .limit(1);
      return row ? version(row) : null;
    },
    async create(createdAt) {
      await tx.insert(personas).values({ userId, createdAt: new Date(createdAt) });
    },
    async append(value) {
      await tx
        .insert(personaVersions)
        .values({ ...value, userId, createdAt: new Date(value.createdAt) });
    },
    async proposals() {
      return (
        await tx
          .select()
          .from(feedbackEvents)
          .where(feedbackOwner)
          .orderBy(desc(feedbackEvents.createdAt), desc(feedbackEvents.id))
          .limit(50)
      ).map(proposal);
    },
    async proposal(id) {
      const [row] = await tx
        .select()
        .from(feedbackEvents)
        .where(and(feedbackOwner, eq(feedbackEvents.id, id)))
        .limit(1);
      return row ? proposal(row) : null;
    },
    async addProposal(value) {
      await tx.insert(feedbackEvents).values({
        ...value,
        userId,
        changes: [...value.changes],
        createdAt: new Date(value.createdAt),
        expiresAt: new Date(value.expiresAt),
      });
    },
    async settle(value) {
      const changed = await tx
        .update(feedbackEvents)
        .set({ status: value.status, appliedVersion: value.appliedVersion })
        .where(
          and(
            feedbackOwner,
            eq(feedbackEvents.id, value.id),
            eq(feedbackEvents.status, "needs_review"),
            or(
              isNull(feedbackEvents.appliedVersion),
              eq(feedbackEvents.appliedVersion, value.appliedVersion ?? 0),
            ),
          ),
        )
        .returning({ id: feedbackEvents.id });
      if (!changed.length) throw new Error("Proposal settlement lost");
    },
    async erase() {
      await tx.delete(personas).where(eq(personas.userId, userId));
    },
  };
}

export function createPersonaStore(db: Database): PersonaStore {
  return {
    read: (userId, work) => withUser(db, { userId }, (tx) => work(personaTransaction(tx, userId))),
    write: (userId, work) =>
      withUserWrite(db, userId, (tx) => work(personaTransaction(tx, userId))),
  };
}
