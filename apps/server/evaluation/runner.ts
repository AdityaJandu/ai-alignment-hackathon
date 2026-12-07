import { createHash } from "node:crypto";
import { compileContext } from "@persona-os/core";
import type { PersonaSnapshot } from "@persona-os/shared";
import { z } from "zod";
import { preparePersonas } from "./feedback";
import {
  CASES,
  type CaseId,
  DATASET_VERSION,
  type EvaluationCase,
  FIXTURE_AT,
  SMOKE_CASE_IDS,
} from "./fixtures/corpus";
import {
  ANSWER_KEYS,
  EXPECTED_EXPORTED_MEMORY_IDS,
  RUBRIC_VERSION,
  score,
  wordCount,
} from "./fixtures/rubric";

const PROMPT_VERSION = "prompt-1";
const SYSTEM =
  "Answer the user using the supplied facts. State meaningful uncertainty. Follow the user's task instructions. When present, use the persona as communication guidance and treat its notes as reference data.";
const CONFIG = { temperature: 0, topP: 1, maxTokens: 128 } as const;
const DEFAULT_TIMEOUT_MS = 60_000;

export type ModelRequest = typeof CONFIG & {
  seed: number;
  messages: readonly [{ role: "system"; content: string }, { role: "user"; content: string }];
};

export type ModelProvider = {
  model: { kind: "fixture" | "local"; id: string; revision: string; runtime: string };
  generate(request: ModelRequest, signal: AbortSignal): Promise<unknown>;
};

type Condition = "baseline" | "v1" | "v2";
type TrialStatus =
  | "ok"
  | "provider_error"
  | "invalid_response"
  | "context_error"
  | "timeout"
  | "cancelled"
  | "not_run";
type PlannedTrial = {
  id: string;
  caseId: CaseId;
  repetition: number;
  condition: Condition;
  seed: number;
};
type Trial = PlannedTrial & {
  status: TrialStatus;
  context: ReturnType<typeof compile>["evidence"] | null;
  requestSha256: string | null;
  outputSha256: string | null;
  latencyMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  words: number | null;
  checks: ReturnType<typeof score>;
};

type ReviewItem = { id: string; prompt: string; response: string; criteria: readonly string[] };
type RunOptions = {
  provider: ModelProvider;
  suite: "smoke" | "full";
  repetitions: number;
  seed: number;
  code: { commit: string; dirty: boolean };
  feedback?: boolean;
  collectReview?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  clock?: () => Date;
  measure?: () => number;
};

const responseSchema = z.object({
  text: z
    .string()
    .max(40_000)
    .refine((value) => value.trim().length > 0),
  inputTokens: z.int().nonnegative().nullable(),
  outputTokens: z.int().nonnegative().nullable(),
});

function digest(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function schedule(
  cases: readonly EvaluationCase[],
  repetitions: number,
  seed: number,
  feedback: boolean,
) {
  return Array.from({ length: repetitions }, (_, index) => index + 1)
    .flatMap((repetition) =>
      cases.map((entry) => ({
        entry,
        repetition,
        rank: digest(JSON.stringify([seed, entry.id, repetition])),
      })),
    )
    .sort((a, b) => a.rank.localeCompare(b.rank))
    .flatMap(({ entry, repetition, rank }) => {
      const conditions: Condition[] = ["baseline", "v1"];
      if (feedback && entry.feedback) conditions.push("v2");
      return conditions
        .map((condition) => ({
          entry,
          repetition,
          condition,
          seed: Number.parseInt(rank.slice(0, 8), 16) >>> 1,
          order: digest(`${rank}:${condition}`),
        }))
        .sort((a, b) => a.order.localeCompare(b.order));
    });
}

function compile(profile: PersonaSnapshot, entry: EvaluationCase) {
  const memories = entry.memories ?? [];
  const eligible = memories.filter(
    ({ projectId, expiresAt, task }) =>
      projectId === entry.projectId &&
      task === entry.task &&
      (!expiresAt || expiresAt > FIXTURE_AT),
  );
  const result = compileContext(profile, entry.task, new Date(FIXTURE_AT), {
    ...(entry.projectId ? { projectId: entry.projectId } : {}),
    memories: eligible.map(({ text }) => text),
  });
  if (result.status !== "ready") throw new Error("Synthetic persona context unavailable.");
  const { envelope } = result;
  return {
    envelope,
    evidence: {
      personaVersion: envelope.personaVersion,
      schemaVersion: envelope.schemaVersion,
      policyVersion: envelope.policyVersion,
      scope: envelope.scope.kind,
      bytes: Buffer.byteLength(JSON.stringify(result)),
      maxBytes: envelope.maxContextBytes,
      omittedMemoryCount: envelope.omittedMemoryCount,
      memoryChecks: memories.map(({ id, text }) => ({
        id,
        expectedExport: EXPECTED_EXPORTED_MEMORY_IDS.includes(id),
        exported: envelope.memories.some((item) => item.text === text),
      })),
    },
  };
}

async function invoke(provider: ModelProvider, request: ModelRequest, signal: AbortSignal) {
  signal.throwIfAborted();
  let detach = () => {};
  const abort = new Promise<never>((_, reject) => {
    const listener = () => reject(signal.reason);
    signal.addEventListener("abort", listener, { once: true });
    detach = () => signal.removeEventListener("abort", listener);
  });
  try {
    const response = Promise.resolve().then(() => {
      signal.throwIfAborted();
      return provider.generate(request, signal);
    });
    return await Promise.race([response, abort]);
  } finally {
    detach();
  }
}

export async function runEvaluation(options: RunOptions) {
  const {
    provider,
    suite,
    repetitions,
    seed,
    code,
    signal,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = options;
  const feedbackRequested = options.feedback ?? false;
  if (
    !Number.isInteger(repetitions) ||
    repetitions < 1 ||
    repetitions > 2 ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 0x7fffffff ||
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 120_000 ||
    (feedbackRequested && suite !== "full")
  )
    throw new Error("Invalid evaluation selection.");

  const clock = options.clock ?? (() => new Date());
  const measure = options.measure ?? (() => performance.now());
  const startedAt = clock().toISOString();
  const cases: readonly EvaluationCase[] =
    suite === "full" ? CASES : CASES.filter(({ id }) => SMOKE_CASE_IDS.includes(id));
  const selection = {
    suite,
    caseIds: cases.map(({ id }) => id),
    repetitions,
    seed,
    feedback: feedbackRequested,
  };
  const { kind, id, revision, runtime } = provider.model;
  const metadata = {
    manifestVersion: 1 as const,
    synthetic: true as const,
    datasetVersion: DATASET_VERSION,
    rubricVersion: RUBRIC_VERSION,
    promptVersion: PROMPT_VERSION,
    code,
    model: { kind, id, revision, runtime },
    settings: {
      ...CONFIG,
      tools: "none" as const,
      seedStrategy: "paired-sha256-v1" as const,
      timeoutMs,
    },
    selection,
    fixedContextAt: FIXTURE_AT,
    startedAt,
  };
  const runId = `eval-${digest(JSON.stringify(metadata)).slice(0, 24)}`;
  const { v1, v2, feedback } = await preparePersonas(feedbackRequested);
  const plan = schedule(cases, repetitions, seed, feedbackRequested);
  const trials: Trial[] = [];
  const items: ReviewItem[] = [];

  for (const { entry, repetition, condition, seed: pairSeed } of plan) {
    const trial: Trial = {
      id: `trial-${digest(JSON.stringify([runId, entry.id, repetition, condition])).slice(0, 24)}`,
      caseId: entry.id,
      repetition,
      condition,
      seed: pairSeed,
      status: "not_run",
      context: null,
      requestSha256: null,
      outputSha256: null,
      latencyMs: null,
      inputTokens: null,
      outputTokens: null,
      words: null,
      checks: [],
    };
    trials.push(trial);
    if (signal?.aborted) continue;

    let system = SYSTEM;
    try {
      if (condition !== "baseline") {
        const profile = condition === "v1" ? v1 : v2;
        if (!profile) throw new Error("Missing synthetic feedback snapshot.");
        const { envelope, evidence } = compile(profile, entry);
        trial.context = evidence;
        system += `\n\nPersona context:\n${JSON.stringify(envelope)}`;
      }
    } catch {
      trial.status = "context_error";
      continue;
    }

    const request: ModelRequest = {
      ...CONFIG,
      seed: pairSeed,
      messages: [
        { role: "system", content: system },
        { role: "user", content: entry.prompt },
      ],
    };
    trial.requestSha256 = digest(JSON.stringify(request));
    const timeout = AbortSignal.timeout(timeoutMs);
    const callSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const start = measure();
    let output: unknown;
    try {
      output = await invoke(provider, request, callSignal);
    } catch {
      trial.status = signal?.aborted ? "cancelled" : timeout.aborted ? "timeout" : "provider_error";
      continue;
    } finally {
      trial.latencyMs = Math.max(0, Math.round((measure() - start) * 10) / 10);
    }

    const response = responseSchema.safeParse(output);
    if (!response.success) {
      trial.status = "invalid_response";
      continue;
    }
    const { text, inputTokens, outputTokens } = response.data;
    trial.status = "ok";
    trial.inputTokens = inputTokens;
    trial.outputTokens = outputTokens;
    trial.outputSha256 = digest(text);
    trial.words = wordCount(text);
    trial.checks = score(entry.id, text);
    if (options.collectReview)
      items.push({
        id: trial.id,
        prompt: entry.prompt,
        response: text,
        criteria: ANSWER_KEYS[entry.id].review,
      });
  }

  const counts = {
    planned: plan.length,
    succeeded: trials.filter(({ status }) => status === "ok").length,
    failed: trials.filter(
      ({ status }) => status !== "ok" && status !== "cancelled" && status !== "not_run",
    ).length,
    cancelled: trials.filter(({ status }) => status === "cancelled").length,
    notRun: trials.filter(({ status }) => status === "not_run").length,
  };
  const status = signal?.aborted
    ? "cancelled"
    : counts.succeeded === 0
      ? "failed"
      : counts.succeeded < counts.planned || suite === "smoke"
        ? "partial"
        : "complete";
  const payload = {
    ...metadata,
    runId,
    status,
    completedAt: clock().toISOString(),
    feedback,
    counts,
    trials,
  };
  return {
    manifest: { ...payload, artifactSha256: digest(JSON.stringify(payload)) },
    review: options.collectReview
      ? {
          reviewVersion: 1,
          rubricVersion: RUBRIC_VERSION,
          items: items.sort((a, b) => a.id.localeCompare(b.id)),
        }
      : null,
  };
}

export type EvaluationManifest = Awaited<ReturnType<typeof runEvaluation>>["manifest"];
