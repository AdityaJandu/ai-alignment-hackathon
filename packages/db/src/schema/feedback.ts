import type { StoredProposal } from "@persona-os/core";
import type { PreferenceChange, PreferencePatch } from "@persona-os/shared";
import {
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { personas, personaVersions } from "./persona";

export const feedbackEvents = pgTable(
  "feedback_events",
  {
    userId: text("user_id")
      .notNull()
      .references(() => personas.userId, { onDelete: "cascade" }),
    id: text("id").notNull(),
    channel: text("channel").$type<StoredProposal["channel"]>().notNull(),
    connectionId: text("connection_id"),
    baseVersion: integer("base_version").notNull(),
    patch: jsonb("patch").$type<PreferencePatch>().notNull(),
    changes: jsonb("changes").$type<PreferenceChange[]>().notNull(),
    status: text("status").$type<StoredProposal["status"]>().notNull(),
    fingerprint: text("fingerprint").notNull(),
    policyVersion: text("policy_version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    appliedVersion: integer("applied_version"),
  },
  (row) => [
    primaryKey({ columns: [row.userId, row.id] }),
    foreignKey({
      name: "feedback_base_owner_fk",
      columns: [row.userId, row.baseVersion],
      foreignColumns: [personaVersions.userId, personaVersions.version],
    }).onDelete("cascade"),
    foreignKey({
      name: "feedback_applied_owner_fk",
      columns: [row.userId, row.appliedVersion],
      foreignColumns: [personaVersions.userId, personaVersions.version],
    }).onDelete("cascade"),
    index("feedback_owner_created_idx").on(row.userId, row.createdAt.desc()),
    index("feedback_expiry_idx").on(row.expiresAt),
  ],
);
