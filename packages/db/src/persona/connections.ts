import type { ConnectionRecord, ConnectionStore } from "@persona-os/core";
import { type Connection, capabilities } from "@persona-os/shared";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import type { Database } from "../client";
import { mcpConnections, personas } from "../schema";
import { rowCount, verifyConnectionSql } from "../sql-helpers";
import { type Tx, withUser, withUserWrite } from "../tenant";

const columns = {
  id: mcpConnections.id,
  label: mcpConnections.label,
  scopes: mcpConnections.scopes,
  issuedAt: mcpConnections.issuedAt,
  expiresAt: mcpConnections.expiresAt,
  revokedAt: mcpConnections.revokedAt,
};

function publicConnection(
  row: Pick<typeof mcpConnections.$inferSelect, keyof typeof columns>,
): Connection {
  return {
    ...row,
    issuedAt: row.issuedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    revokedAt: row.revokedAt?.toISOString() ?? null,
  };
}

async function list(tx: Tx, userId: string) {
  return (
    await tx
      .select(columns)
      .from(mcpConnections)
      .where(eq(mcpConnections.userId, userId))
      .orderBy(desc(mcpConnections.issuedAt))
      .limit(50)
  ).map(publicConnection);
}

export function createConnectionStore(db: Database): ConnectionStore {
  return {
    list: (userId) => withUser(db, { userId }, (tx) => list(tx, userId)),
    write: (userId, work) =>
      withUserWrite(db, userId, (tx) =>
        work({
          async hasProfile() {
            const [row] = await tx
              .select({ id: personas.userId })
              .from(personas)
              .where(eq(personas.userId, userId))
              .limit(1);
            return !!row;
          },
          async countActive(now) {
            const [row] = await tx
              .select({ count: rowCount })
              .from(mcpConnections)
              .where(
                and(
                  eq(mcpConnections.userId, userId),
                  isNull(mcpConnections.revokedAt),
                  gt(mcpConnections.expiresAt, now),
                ),
              );
            return row?.count ?? 0;
          },
          async get(id) {
            const [row] = await tx
              .select(columns)
              .from(mcpConnections)
              .where(and(eq(mcpConnections.userId, userId), eq(mcpConnections.id, id)))
              .limit(1);
            return row ? publicConnection(row) : null;
          },
          async save(value: ConnectionRecord) {
            const issuedAt = new Date(value.issuedAt);
            const expiresAt = new Date(value.expiresAt);
            await tx
              .insert(mcpConnections)
              .values({ ...value, userId, issuedAt, expiresAt, revokedAt: null })
              .onConflictDoUpdate({
                target: mcpConnections.id,
                set: { digest: value.digest, issuedAt, expiresAt, audience: value.audience },
                setWhere: eq(mcpConnections.userId, userId),
              });
          },
          async revoke(id, revokedAt) {
            const [row] = await tx
              .update(mcpConnections)
              .set({ revokedAt })
              .where(and(eq(mcpConnections.userId, userId), eq(mcpConnections.id, id)))
              .returning(columns);
            if (!row) throw new Error("Connection revocation lost");
            return publicConnection(row);
          },
        }),
      ),
    async verify(input) {
      const [found] = (await db.execute(verifyConnectionSql(input))).rows;
      if (!found || typeof found.user_id !== "string" || typeof found.id !== "string") return null;
      const scopes = capabilities.array().safeParse(found.scopes);
      if (!scopes.success) return null;
      return {
        kind: "connection",
        userId: found.user_id,
        connectionId: found.id,
        scopes: scopes.data,
      };
    },
  };
}
