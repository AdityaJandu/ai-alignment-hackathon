import type { MemoryConfidence, MemoryKind, Task } from "@persona-os/shared";
import { foreignKey, index, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { eligibleMemoryIndex } from "../sql-helpers";
import { personas } from "./persona";

export const projectScopes = pgTable(
  "project_scopes",
  {
    userId: text("user_id")
      .notNull()
      .references(() => personas.userId, { onDelete: "cascade" }),
    id: uuid("id").notNull(),
    label: text("label").notNull(),
  },
  (row) => [primaryKey({ columns: [row.userId, row.id] })],
);

export const memories = pgTable(
  "memories",
  {
    userId: text("user_id")
      .notNull()
      .references(() => personas.userId, { onDelete: "cascade" }),
    id: uuid("id").notNull(),
    projectId: uuid("project_id"),
    text: text("text").notNull(),
    kind: text("kind").$type<MemoryKind>().notNull(),
    source: text("source").$type<"user">().notNull(),
    task: text("task").$type<Task>(),
    confidence: text("confidence").$type<MemoryConfidence>().notNull(),
    sensitivity: text("sensitivity").$type<"standard" | "restricted">().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    supersededBy: uuid("superseded_by"),
    policyVersion: text("policy_version").notNull(),
  },
  (row) => [
    primaryKey({ columns: [row.userId, row.id] }),
    foreignKey({
      name: "memories_project_owner_fk",
      columns: [row.userId, row.projectId],
      foreignColumns: [projectScopes.userId, projectScopes.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "memories_supersession_owner_fk",
      columns: [row.userId, row.supersededBy],
      foreignColumns: [row.userId, row.id],
    }).onDelete("cascade"),
    index("memories_context_idx")
      .on(row.userId, row.projectId, row.createdAt.desc(), row.id)
      .where(eligibleMemoryIndex(row.approvedAt, row.supersededBy)),
    index("memories_expiry_idx").on(row.expiresAt),
    index("memories_owner_project_idx").on(row.userId, row.projectId),
    index("memories_owner_supersession_idx").on(row.userId, row.supersededBy),
  ],
);
