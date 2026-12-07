import { AppError } from "@persona-os/platform/errors";
import {
  type ContextEnvelope,
  type ContextResult,
  contextResultSchema,
  MAX_CONTEXT_BYTES,
  type PersonaSnapshot,
  type Preferences,
  SCHEMA_VERSION,
  type Task,
} from "@persona-os/shared";
import { localPolicy, type Policy } from "../policy/local";

function render(preferences: Preferences) {
  const { global, coding } = preferences;
  return [
    "Assess factual claims against the evidence. Explain meaningful disagreements and state uncertainty.",
    global.detail &&
      {
        concise: "Keep answers concise.",
        balanced: "Give the answer with necessary context.",
        detailed: "Explain the reasoning and relevant details.",
      }[global.detail],
    global.tone &&
      { direct: "Use a direct tone.", neutral: "Use a neutral tone.", warm: "Use a warm tone." }[
        global.tone
      ],
    global.disagreement &&
      {
        tactful: "Raise disagreements tactfully.",
        direct: "State disagreements plainly.",
        "evidence-first": "Lead with evidence when challenging an assumption.",
      }[global.disagreement],
    global.clarify &&
      {
        "when-blocked": "Ask for clarification when a missing detail blocks progress.",
        early: "Ask early about ambiguities that affect the outcome.",
      }[global.clarify],
    global.format &&
      { bullets: "Use bullets for distinct points.", prose: "Prefer short paragraphs." }[
        global.format
      ],
    coding.testing &&
      {
        targeted: "Run focused tests for changed behavior.",
        "test-first": "Write a failing test before changing behavior.",
      }[coding.testing],
    coding.workflow &&
      { minimal: "Prefer the smallest complete change.", stepwise: "Work in verifiable steps." }[
        coding.workflow
      ],
    coding.language && `Prefer ${coding.language} when the project permits a language choice.`,
  ].filter((line): line is string => typeof line === "string");
}

export function compileContext(
  profile: PersonaSnapshot,
  task: Task,
  now: Date,
  options?: {
    projectId?: string;
    memories?: readonly string[];
    policy?: Policy;
  },
): ContextResult {
  const policy = options?.policy ?? localPolicy;
  const decision = policy.preferences(profile.preferences);
  if (profile.schemaVersion !== SCHEMA_VERSION || !decision.allowed) {
    throw AppError.unavailable("This profile cannot currently be loaded.");
  }
  const preferences = {
    global: decision.value.global,
    coding: task === "coding" || task === "review" ? decision.value.coding : {},
  };
  const envelope: ContextEnvelope = {
    schemaVersion: SCHEMA_VERSION,
    personaVersion: profile.version,
    policyVersion: policy.version,
    scope: options?.projectId
      ? { kind: "project", projectId: options.projectId }
      : { kind: "personal" },
    task,
    generatedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 300_000).toISOString(),
    maxContextBytes: MAX_CONTEXT_BYTES,
    preferences,
    guidance: render(preferences),
    memories: [],
    omittedMemoryCount: options?.memories?.length ?? 0,
  };
  const result: ContextResult = { status: "ready", envelope };
  const bytes = () => new TextEncoder().encode(JSON.stringify(result)).length;
  for (const item of options?.memories ?? []) {
    if (envelope.memories.length === 3) break;
    const checked = policy.note(item);
    if (!checked.allowed) continue;
    envelope.memories.push({ text: checked.value, source: "user" });
    envelope.omittedMemoryCount -= 1;
    if (bytes() > MAX_CONTEXT_BYTES) {
      envelope.memories.pop();
      envelope.omittedMemoryCount += 1;
    }
  }
  if (bytes() > MAX_CONTEXT_BYTES)
    throw AppError.unavailable("This profile cannot currently be loaded.");
  return contextResultSchema.parse(result);
}
