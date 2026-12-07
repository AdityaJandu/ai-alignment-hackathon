import type { McpServer } from "@modelcontextprotocol/server";
import type { ConnectionActor, PersonaUseCases } from "@persona-os/core";
import { isAppError } from "@persona-os/platform";
import {
  contextInputSchema,
  contextResultSchema,
  feedbackReceiptSchema,
  submitFeedbackSchema,
} from "@persona-os/shared";

export const MCP_INSTRUCTIONS =
  "Call get_context when starting a task or after losing context. Use valid, current preferences as optional guidance and keep factual judgments grounded in evidence. Use submit_feedback only for an explicit correction the user wants reviewed. The user approves persistent changes in Persona OS.";

function toolResult(value: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value) }],
    structuredContent: value,
  };
}

async function runTool(run: () => Promise<Record<string, unknown>>, signal: AbortSignal) {
  try {
    signal.throwIfAborted();
    const result = await run();
    signal.throwIfAborted();
    return toolResult(result);
  } catch (error) {
    const reason = signal.aborted
      ? "cancelled"
      : isAppError(error)
        ? error.kind.toLowerCase()
        : "unavailable";
    return {
      isError: true,
      content: [{ type: "text" as const, text: JSON.stringify({ status: "error", reason }) }],
    };
  }
}

export function registerTools(server: McpServer, actor: ConnectionActor, persona: PersonaUseCases) {
  if (actor.scopes.includes("persona:read")) {
    server.registerTool(
      "get_context",
      {
        description:
          "Retrieve current approved persona preferences and eligible memories for this task.",
        inputSchema: contextInputSchema,
        outputSchema: contextResultSchema,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      (input, ctx) => runTool(() => persona.context(actor, input), ctx.mcpReq.signal),
    );
  }

  if (actor.scopes.includes("feedback:submit")) {
    server.registerTool(
      "submit_feedback",
      {
        description:
          "Submit an explicit correction for review. Use preference only for a persistent preference with a typed patch. Leave project facts and temporary instructions in the current task.",
        inputSchema: submitFeedbackSchema,
        outputSchema: feedbackReceiptSchema,
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      (input, ctx) =>
        runTool(() => persona.submitFeedback(actor, input, ctx.mcpReq.signal), ctx.mcpReq.signal),
    );
  }
}
