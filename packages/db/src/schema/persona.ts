import type { Preferences, VersionSource } from "@persona-os/shared";
import {
  boolean,
  check,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import { positiveVersion } from "../sql-helpers";
import { user } from "./auth";

export const personas = pgTable("personas", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const personaVersions = pgTable(
  "persona_versions",
  {
    userId: text("user_id")
      .notNull()
      .references(() => personas.userId, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    schemaVersion: integer("schema_version").notNull(),
    policyVersion: text("policy_version").notNull(),
    preferences: jsonb("preferences").$type<Preferences>().notNull(),
    learning: boolean("learning").notNull(),
    source: text("source").$type<VersionSource>().notNull(),
    baseVersion: integer("base_version"),
    commandId: text("command_id").notNull(),
    fingerprint: text("fingerprint").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (row) => [
    primaryKey({ columns: [row.userId, row.version] }),
    unique("persona_versions_user_command_key").on(row.userId, row.commandId),
    check("persona_versions_positive_version", positiveVersion(row.version)),
  ],
);
