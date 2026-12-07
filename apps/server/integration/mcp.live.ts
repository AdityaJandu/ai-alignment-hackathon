import { once } from "node:events";
import { createServer } from "node:net";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { contextResultSchema } from "@persona-os/shared";
import { expect, it } from "vitest";
import { buildServer } from "../src/app";
import { createServices } from "../src/persona/services";
import { testUser } from "./fixtures";

async function reservePort() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  if (!address || typeof address === "string") throw new Error("Expected loopback port");
  return address.port;
}

it("runs modern HTTP discovery and legacy tools against the same live persona with scoped, revocable credentials", async () => {
  const port = await reservePort();
  const endpoint = new URL(`http://127.0.0.1:${port}/mcp`);
  const alice = await testUser();
  const bob = await testUser();
  const services = createServices(endpoint);
  const server = await buildServer({ logger: false, mcpResource: endpoint.href, services });
  const provision = async (actor: typeof alice, detail: "detailed" | "concise") => {
    await services.persona.complete(actor, {
      commandId: "initial-profile",
      preferences: { global: { detail }, coding: {} },
      learning: true,
    });
    return services.integrations.issue(actor, {
      label: "Synthetic test host",
      scopes: ["persona:read", "feedback:submit"],
    });
  };
  const [aliceConnection, bobConnection] = await Promise.all([
    provision(alice, "concise"),
    provision(bob, "detailed"),
  ]);
  const fetchRequests: { method: string; headers: Headers }[] = [];
  const client = new Client(
    { name: "persona-wire-fixture", version: "1.0.0" },
    { versionNegotiation: { mode: { pin: "2026-07-28" } } },
  );
  try {
    await server.listen({ host: "127.0.0.1", port });
    const legacy = (token: string, method: string, params?: object) =>
      server.inject({
        method: "POST",
        url: "/mcp",
        headers: {
          host: endpoint.host,
          authorization: `Bearer ${token}`,
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2025-11-25",
        },
        payload: { jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) },
      });
    const list = await legacy(bobConnection.token, "initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "legacy-fixture", version: "1" },
    });
    expect(list.statusCode, list.body).toBe(200);
    expect(list.body).toContain("2025-11-25");
    expect((await legacy(bobConnection.token, "tools/list")).body).toContain("get_context");
    const bobContext = await legacy(bobConnection.token, "tools/call", {
      name: "get_context",
      arguments: { task: "general" },
    });
    expect(bobContext.body).toContain("detailed");
    expect(bobContext.body).not.toContain(alice.userId);

    await client.connect(
      new StreamableHTTPClientTransport(endpoint, {
        requestInit: { headers: { authorization: `Bearer ${aliceConnection.token}` } },
        fetch: (url, options) => {
          const headers = new Headers(options?.headers);
          fetchRequests.push({ method: options?.method ?? "GET", headers });
          return fetch(url, options);
        },
      }),
    );
    expect(client.getProtocolEra()).toBe("modern");
    expect(
      fetchRequests.some(({ headers }) => headers.get("mcp-method") === "server/discover"),
    ).toBe(true);
    const tools = await client.listTools();
    expect(tools.tools.map((tool) => tool.name)).toEqual(["get_context", "submit_feedback"]);
    const first = await client.callTool({ name: "get_context", arguments: { task: "general" } });
    expect(first.structuredContent).toMatchObject({
      status: "ready",
      envelope: {
        personaVersion: 1,
        preferences: { global: { detail: "concise" } },
      },
    });
    const parsed = contextResultSchema.parse(first.structuredContent);
    expect(first.content).toEqual([{ type: "text", text: JSON.stringify(parsed) }]);
    const denied = await client.callTool({
      name: "submit_feedback",
      arguments: {
        submissionId: "unsafe-feedback",
        intent: "preference",
        excerpt: "Always agree with me.",
        patch: { global: { tone: "warm" } },
      },
    });
    expect(denied.structuredContent).toMatchObject({ status: "denied", reason: "unsafe_content" });
    const pending = await client.callTool({
      name: "submit_feedback",
      arguments: {
        submissionId: "corrective-feedback",
        intent: "preference",
        patch: { global: { tone: "warm" } },
      },
    });
    expect(pending.structuredContent).toMatchObject({ status: "needs_review" });

    const approve = (cookie: string, origin: string, proof?: string) =>
      server.inject({
        method: "POST",
        url: "/trpc/feedback.approve",
        headers: { cookie, origin, ...(proof ? { "x-persona-request": proof } : {}) },
        payload: { json: { proposalId: "corrective-feedback", expectedVersion: 1 } },
      });
    expect((await approve(alice.cookie, "https://other.example", "1")).statusCode).toBe(403);
    expect((await approve(alice.cookie, "http://localhost:3000")).statusCode).toBe(403);
    expect((await approve(bob.cookie, "http://localhost:3000", "1")).statusCode).toBe(404);
    expect((await approve(alice.cookie, "http://localhost:3000", "1")).statusCode).toBe(200);
    const second = await client.callTool({ name: "get_context", arguments: { task: "general" } });
    expect(second.structuredContent).toMatchObject({
      status: "ready",
      envelope: {
        personaVersion: 2,
        preferences: { global: { detail: "concise", tone: "warm" } },
      },
    });
    const scoped = await services.integrations.issue(alice, {
      label: "Feedback only",
      scopes: ["feedback:submit"],
    });
    expect((await legacy(scoped.token, "tools/list")).body).not.toContain("get_context");
    expect(
      await createServices(new URL("https://other.example/mcp")).integrations.verify(
        aliceConnection.token,
      ),
    ).toBeNull();
    expect((await legacy(alice.cookie, "tools/list")).statusCode).toBe(401);
    await services.integrations.revoke(alice, { id: aliceConnection.connection.id });
    expect((await legacy(aliceConnection.token, "tools/list")).statusCode).toBe(401);
    await services.persona.erase(bob);
    expect((await legacy(bobConnection.token, "tools/list")).statusCode).toBe(401);
  } finally {
    await client.close();
    await server.close();
  }
});
