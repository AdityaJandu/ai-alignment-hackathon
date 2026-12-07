import type { EvaluationRun } from "@persona-os/shared";
import { index, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { personas } from "./persona";

export const evaluationRuns = pgTable(
  "evaluation_runs",
  {
    userId: text("user_id")
      .notNull()
      .references(() => personas.userId, { onDelete: "cascade" }),
    id: text("id").notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }).notNull(),
    result: jsonb("result").$type<EvaluationRun>().notNull(),
  },
  (row) => [
    primaryKey({ columns: [row.userId, row.id] }),
    index("evaluation_runs_owner_completed_idx").on(row.userId, row.completedAt.desc()),
  ],
);
