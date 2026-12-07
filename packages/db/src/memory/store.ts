import type { CandidateScope, MemoryStore, MemoryTx } from "@persona-os/core";
import { and, desc, eq, gt, isNotNull, isNull, or } from "drizzle-orm";
import type { Database } from "../client";
import { memories, personas, projectScopes } from "../schema";
import { preferExactTask } from "../sql-helpers";
import { type Tx, withUser, withUserWrite } from "../tenant";

const memoryOwner = (userId: string) => eq(memories.userId, userId);
const projectOwner = (userId: string) => eq(projectScopes.userId, userId);

export function eligibleMemoryQuery(
  tx: Tx,
  userId: string,
  { projectId, task, asOf }: CandidateScope,
) {
  return tx
    .select({
      id: memories.id,
      text: memories.text,
      task: memories.task,
      confidence: memories.confidence,
      createdAt: memories.createdAt,
    })
    .from(memories)
    .where(
      and(
        memoryOwner(userId),
        projectId === null ? isNull(memories.projectId) : eq(memories.projectId, projectId),
        isNotNull(memories.approvedAt),
        isNull(memories.supersededBy),
        eq(memories.sensitivity, "standard"),
        or(isNull(memories.expiresAt), gt(memories.expiresAt, asOf)),
        or(isNull(memories.task), eq(memories.task, task)),
      ),
    )
    .orderBy(preferExactTask(memories.task, task), desc(memories.createdAt), memories.id)
    .limit(30);
}

export function memoryTransaction(tx: Tx, userId: string): MemoryTx {
  const item = (id: string) => and(memoryOwner(userId), eq(memories.id, id));
  const project = (id: string) => and(projectOwner(userId), eq(projectScopes.id, id));
  const projectFields = { id: projectScopes.id, label: projectScopes.label };
  return {
    async hasProfile() {
      const [row] = await tx
        .select({ id: personas.userId })
        .from(personas)
        .where(eq(personas.userId, userId))
        .limit(1);
      return row !== undefined;
    },
    projects: async () =>
      tx
        .select(projectFields)
        .from(projectScopes)
        .where(projectOwner(userId))
        .orderBy(projectScopes.label, projectScopes.id)
        .limit(100),
    async project(id) {
      const [row] = await tx.select(projectFields).from(projectScopes).where(project(id)).limit(1);
      return row ?? null;
    },
    async insertProject(value) {
      await tx.insert(projectScopes).values({ ...value, userId });
    },
    async deleteProject(id) {
      const result = await tx
        .delete(projectScopes)
        .where(project(id))
        .returning({ id: projectScopes.id });
      return result.length > 0;
    },
    list: async () =>
      tx
        .select()
        .from(memories)
        .where(memoryOwner(userId))
        .orderBy(desc(memories.createdAt), memories.id)
        .limit(100),
    async find(id) {
      const [row] = await tx.select().from(memories).where(item(id)).limit(1);
      return row ?? null;
    },
    async insert(record) {
      await tx.insert(memories).values({ ...record, userId });
    },
    async approve(id, changes) {
      await tx.update(memories).set(changes).where(item(id));
    },
    async supersede(id, replacementId) {
      await tx.update(memories).set({ supersededBy: replacementId }).where(item(id));
    },
    async delete(id) {
      const result = await tx.delete(memories).where(item(id)).returning({ id: memories.id });
      return result.length > 0;
    },
    candidates: async (scope) => eligibleMemoryQuery(tx, userId, scope),
  };
}

export function createMemoryStore(db: Database): MemoryStore {
  return {
    read: (userId, work) => withUser(db, { userId }, (tx) => work(memoryTransaction(tx, userId))),
    write: (userId, work) => withUserWrite(db, userId, (tx) => work(memoryTransaction(tx, userId))),
  };
}
