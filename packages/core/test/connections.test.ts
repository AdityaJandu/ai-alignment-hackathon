import { expect, it } from "vitest";
import type { ConnectionRecord, ConnectionStore, ConnectionWriter } from "../src/index";
import * as core from "../src/index";

const browser = { kind: "browser", userId: "u1" } as const;
const resource = "https://example.test/mcp";
const initialTime = new Date("2026-01-01T00:00:00Z");

function fixture() {
  const records: ConnectionRecord[] = [];
  let now = initialTime;
  let sequence = 0;
  const projection = ({ digest: _digest, audience: _audience, ...row }: ConnectionRecord) => row;
  const db: ConnectionWriter = {
    hasProfile: async () => true,
    countActive: async () => records.length,
    revoke: async (id, at) => {
      const row = records.find((record) => record.id === id);
      if (!row) throw new Error("Missing connection");
      row.revokedAt = at.toISOString();
      return projection(row);
    },
    get: async (id) => records.filter((record) => record.id === id).map(projection)[0] ?? null,
    save: async (record) => {
      const index = records.findIndex((item) => item.id === record.id);
      if (index < 0) records.push(record);
      else records[index] = record;
    },
  };
  const store: ConnectionStore = {
    list: async () => records.map(projection),
    write: async (_owner, work) => work(db),
    verify: async ({ id, digest, audience }) => {
      const result = records.find(
        (record) =>
          record.id === id &&
          record.digest === digest &&
          record.audience === audience &&
          record.revokedAt === null &&
          Date.parse(record.expiresAt) > now.getTime(),
      );
      return result
        ? { kind: "connection", userId: "u1", connectionId: result.id, scopes: result.scopes }
        : null;
    },
  };
  expect(core).toHaveProperty("createConnectionUseCases");
  const service = core.createConnectionUseCases({
    store,
    resource,
    now: () => now,
    digest: (secret) => `hash:${secret}`,
    random: (bytes) => String(++sequence).padStart(bytes === 16 ? 22 : 43, "a"),
  });
  return {
    service,
    records,
    advance: (ms: number) => {
      now = new Date(initialTime.getTime() + ms);
    },
  };
}

it("issues bounded credentials once and rotates access without exposing digests on list", async () => {
  const { service, records } = fixture();
  const first = await service.issue(browser, { label: "Zed", scopes: ["persona:read"] });
  expect(first.connection.expiresAt).toBe("2026-01-02T00:00:00.000Z");
  expect(await service.list(browser)).toEqual([first.connection]);
  expect(first.connection).not.toHaveProperty("digest");
  expect(JSON.stringify(records)).not.toContain(first.token);
  expect(await service.verify(first.token)).toMatchObject({
    userId: "u1",
    scopes: ["persona:read"],
  });
  expect(await service.verify("browser-cookie")).toBeNull();
  const next = await service.rotate(browser, { id: first.connection.id });
  expect(await service.verify(first.token)).toBeNull();
  expect(await service.verify(next.token)).toMatchObject({ kind: "connection" });
  const revoked = await service.revoke(browser, { id: next.connection.id });
  expect(await service.revoke(browser, { id: next.connection.id })).toEqual(revoked);
  expect(await service.verify(next.token)).toBeNull();
});

it("rejects an expired credential before it reaches persona operations", async () => {
  const { service, advance } = fixture();
  const issued = await service.issue(browser, { label: "Zed", scopes: ["persona:read"] });
  advance(24 * 60 * 60 * 1000);
  expect(await service.verify(issued.token)).toBeNull();
});
