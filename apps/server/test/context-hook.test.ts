import { expect, it } from "vitest";
import { contextForHook } from "../integrations/context-hook";

const at = new Date("2026-01-01T00:00:00Z");
const context = {
  status: "ready",
  envelope: {
    schemaVersion: 1,
    personaVersion: 2,
    policyVersion: "local-1",
    scope: { kind: "personal" },
    task: "coding",
    generatedAt: at.toISOString(),
    expiresAt: "2026-01-01T00:05:00.000Z",
    maxContextBytes: 4096,
    preferences: { global: {}, coding: {} },
    guidance: ["Assess evidence."],
    memories: [],
    omittedMemoryCount: 0,
  },
};

it("emits validated current guidance for a supported local hook event", async () => {
  const output = await contextForHook("SessionStart", at, async () => context);
  expect(output).toMatchObject({
    hookSpecificOutput: {
      hookEventName: "SessionStart",
      additionalContext: expect.stringContaining('"personaVersion":2'),
    },
  });
});

it("leaves host defaults on timeout, unsupported events, and an expired envelope", async () => {
  expect(
    await contextForHook("SessionStart", new Date("2026-01-01T00:06:00Z"), async () => context),
  ).toEqual({});
  expect(await contextForHook("UserPromptSubmit", at, async () => context)).toEqual({});
  expect(
    await contextForHook("SessionStart", at, async () => {
      throw new Error("unavailable");
    }),
  ).toEqual({});
});
