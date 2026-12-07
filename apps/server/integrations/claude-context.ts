import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { contextForHook } from "./context-hook";

const output = await contextForHook(process.argv[2] ?? "", new Date(), async () => {
  const token = process.env.PERSONA_MCP_TOKEN;
  const endpoint = process.env.PERSONA_MCP_URL;
  if (!token?.startsWith("pso_") || !endpoint) return null;
  const url = new URL(endpoint);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(url.protocol === "http:" && local)) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/mcp"
  )
    return null;

  const client = new Client(
    { name: "persona-os-claude-context", version: "1.0.0" },
    {
      versionNegotiation: { mode: "auto", probe: { timeoutMs: 1800 } },
    },
  );
  const deadline = AbortSignal.timeout(2500);
  try {
    await client.connect(
      new StreamableHTTPClientTransport(url, {
        requestInit: { headers: { authorization: `Bearer ${token}` } },
        fetch: (input, init) =>
          fetch(input, {
            ...init,
            signal: init?.signal ? AbortSignal.any([deadline, init.signal]) : deadline,
          }),
      }),
      { timeout: 2200 },
    );
    const result = await client.callTool({ name: "get_context", arguments: { task: "coding" } });
    return result.structuredContent;
  } finally {
    await client.close();
  }
});
process.stdout.write(`${JSON.stringify(output)}\n`);
