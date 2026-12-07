import type { EvaluationStore } from "@persona-os/core";
import { evaluationRunSchema } from "@persona-os/shared";
import { and, desc, eq } from "drizzle-orm";
import type { Database } from "../client";
import { evaluationRuns } from "../schema";
import { withUser, withUserWrite } from "../tenant";

const ownedRun = (userId: string, id: string) =>
  and(eq(evaluationRuns.userId, userId), eq(evaluationRuns.id, id));

export function createEvaluationStore(db: Database): EvaluationStore {
  return {
    list: (userId) =>
      withUser(db, { userId }, async (tx) => {
        const rows = await tx
          .select({ result: evaluationRuns.result })
          .from(evaluationRuns)
          .where(eq(evaluationRuns.userId, userId))
          .orderBy(desc(evaluationRuns.completedAt))
          .limit(25);
        return rows.map(({ result }) => evaluationRunSchema.parse(result));
      }),
    get: (userId, id) =>
      withUser(db, { userId }, async (tx) => {
        const [row] = await tx
          .select({ result: evaluationRuns.result })
          .from(evaluationRuns)
          .where(ownedRun(userId, id))
          .limit(1);
        return row ? evaluationRunSchema.parse(row.result) : null;
      }),
    save: (userId, run) =>
      withUserWrite(db, userId, async (tx) => {
        const [row] = await tx
          .insert(evaluationRuns)
          .values({
            userId,
            id: run.runId,
            completedAt: new Date(run.completedAt),
            result: run,
          })
          .onConflictDoUpdate({
            target: [evaluationRuns.userId, evaluationRuns.id],
            set: { completedAt: new Date(run.completedAt), result: run },
          })
          .returning({ result: evaluationRuns.result });
        if (!row) throw new Error("Evaluation import did not persist");
        return evaluationRunSchema.parse(row.result);
      }),
    remove: (userId, id) =>
      withUserWrite(db, userId, async (tx) => {
        await tx.delete(evaluationRuns).where(ownedRun(userId, id));
      }),
  };
}
