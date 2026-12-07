import type { Capability } from "@persona-os/shared";
import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { personas } from "./persona";

export const mcpConnections = pgTable(
  "mcp_connections",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => personas.userId, { onDelete: "cascade" }),
    digest: text("digest").notNull(),
    audience: text("audience").notNull(),
    label: text("label").notNull(),
    scopes: text("scopes").array().$type<Capability[]>().notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (row) => [
    index("mcp_connections_owner_issued_idx").on(row.userId, row.issuedAt.desc()),
    index("mcp_connections_owner_expiry_idx").on(row.userId, row.expiresAt),
  ],
);
