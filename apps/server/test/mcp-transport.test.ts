import { expect, it } from "vitest";
import { buildServer } from "../src/app";

const endpoint = "http://localhost:4000/mcp";

it("applies host and origin checks before disclosing protocol information", async () => {
  const server = await buildServer({ logger: false, mcpResource: endpoint });
  try {
    const submit = (headers: Record<string, string>) =>
      server.inject({
        method: "POST",
        url: "/mcp",
        headers,
        payload: { jsonrpc: "2.0", id: 1, method: "tools/list" },
      });
    expect((await submit({ host: "other.example" })).statusCode).toBe(403);
    expect(
      (await submit({ host: "localhost:4000", origin: "https://other.example" })).statusCode,
    ).toBe(403);
    const response = await submit({ host: "localhost:4000" });
    expect(response.statusCode).toBe(401);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.headers["www-authenticate"]).toBe('Bearer realm="persona-os"');
  } finally {
    await server.close();
  }
});

it("does not disclose database parameters through tRPC error logging", async () => {
  const { logTRPCError } = await import("../src/app");
  const emitted: unknown[] = [];
  logTRPCError(
    { error: (value) => emitted.push(value), warn: (value) => emitted.push(value) },
    {
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Request failed",
        cause: new Error("database query contained private-input-1234"),
      },
    },
  );
  expect(JSON.stringify(emitted)).not.toContain("private-input-1234");
  expect(emitted[0]).not.toHaveProperty("err");
});

it("isolates an exhausted connection quota from another connection for the same owner", async () => {
  const { createServices } = await import("../src/persona/services");
  const services = createServices(new URL(endpoint));
  const userId = crypto.randomUUID();
  services.integrations.verify = async (token) => ({
    kind: "connection",
    connectionId: token,
    userId,
    scopes: ["persona:read"],
  });
  const server = await buildServer({ logger: false, mcpResource: endpoint, services });
  try {
    const request = (token: string) =>
      server.inject({
        method: "POST",
        url: "/mcp",
        headers: {
          host: "localhost:4000",
          authorization: `Bearer ${token}`,
          accept: "application/json, text/event-stream",
        },
        payload: { jsonrpc: "2.0", method: "tools/list", id: "probe" },
      });
    for (let i = 0; i < 30; i += 1) expect((await request("first")).statusCode).toBe(200);
    const exhausted = await request("first");
    expect(exhausted.statusCode).toBe(429);
    expect(exhausted.headers["retry-after"]).toBeDefined();
    expect((await request("second")).statusCode).toBe(200);
  } finally {
    await server.close();
  }
});

it("rejects oversized and malformed payloads with a trace ID before dispatch", async () => {
  const { createServices } = await import("../src/persona/services");
  const services = createServices(new URL(endpoint));
  services.integrations.verify = async () => ({
    kind: "connection",
    connectionId: crypto.randomUUID(),
    userId: crypto.randomUUID(),
    scopes: ["persona:read"],
  });
  const server = await buildServer({ logger: false, mcpResource: endpoint, services });
  try {
    const headers = {
      host: "localhost:4000",
      authorization: "Bearer synthetic",
      "content-type": "application/json",
    };
    const submit = (payload: string) =>
      server.inject({ method: "POST", url: "/mcp", headers, payload });
    const malformed = await submit("{");
    expect(malformed.statusCode).toBe(400);
    expect(malformed.headers["x-trace-id"]).toBeDefined();
    expect(malformed.json()).toMatchObject({ error: { code: -32700 } });
    expect((await submit(JSON.stringify({ data: "a".repeat(17000) }))).statusCode).toBe(413);
  } finally {
    await server.close();
  }
});
