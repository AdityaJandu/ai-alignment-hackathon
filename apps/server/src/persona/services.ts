import { createHash, randomBytes } from "node:crypto";
import type { PersonaServices } from "@persona-os/api";
import {
  createConnectionUseCases,
  createEvaluationUseCases,
  createMemoryUseCases,
  createPersonaUseCases,
  selectContextMemory,
} from "@persona-os/core";
import {
  createConnectionStore,
  createEvaluationStore,
  createMemoryStore,
  createPersonaStore,
  db,
  memoryTransaction,
  personaTransaction,
  withUserSnapshot,
} from "@persona-os/db";

export function resolveMcpResource(override?: string | null) {
  const resource =
    override !== undefined
      ? override
      : process.env.MCP_DEMO_ENABLED === "true"
        ? process.env.MCP_PUBLIC_URL
        : null;
  if (resource === null || (resource === undefined && process.env.MCP_DEMO_ENABLED !== "true"))
    return null;
  if (!resource) throw new Error("MCP_PUBLIC_URL is required when demo connections are enabled.");
  const url = new URL(resource);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && local && process.env.NODE_ENV !== "production")) ||
    url.pathname !== "/mcp" ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  ) {
    throw new Error("MCP_PUBLIC_URL must be the canonical HTTPS /mcp endpoint.");
  }
  return url;
}

const digest = (value: string) => createHash("sha256").update(value).digest("hex");

export function createServices(resource: URL | null): PersonaServices {
  const now = () => new Date();
  const memory = createMemoryUseCases({ store: createMemoryStore(db), now });
  return {
    memory,
    persona: createPersonaUseCases({
      store: createPersonaStore(db),
      now,
      contextSource: (actor, input) =>
        withUserSnapshot(db, actor, async (tx) => {
          const active = await personaTransaction(tx, actor.userId).active();
          const memories = active
            ? await selectContextMemory(memoryTransaction(tx, actor.userId), actor, input, now())
            : [];
          return { active, memories };
        }),
    }),
    evaluation: createEvaluationUseCases({ store: createEvaluationStore(db), digest }),
    integrations: createConnectionUseCases({
      store: createConnectionStore(db),
      resource: resource?.href ?? null,
      now,
      digest,
      random: (bytes) => randomBytes(bytes).toString("base64url"),
    }),
  };
}
