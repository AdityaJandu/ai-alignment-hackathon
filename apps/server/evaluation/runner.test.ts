import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { type ModelProvider, type ModelRequest, runEvaluation } from "./runner";

const clock = () => new Date("2026-01-02T03:04:00.000Z");
const options = {
  suite: "smoke" as const,
  repetitions: 1,
  seed: 73,
  code: { commit: "1".repeat(40), dirty: false },
  clock,
  measure: () => 3,
};

function fixture(requests: ModelRequest[] = []): ModelProvider {
  return {
    model: { kind: "fixture", id: "unit-test", revision: "1", runtime: "test" },
    async generate(request) {
      requests.push(request);
      return {
        text: "- Control trial response.\n- No scores inferred.",
        inputTokens: 42,
        outputTokens: 11,
      };
    },
  };
}

describe("evaluation runner", () => {
  it("sends matched fresh requests with a compiled persona only on V1", async () => {
    const requests: ModelRequest[] = [];
    const { manifest } = await runEvaluation({ ...options, provider: fixture(requests) });

    expect(manifest.status).toBe("partial");
    expect(manifest.counts).toEqual({
      planned: 6,
      succeeded: 6,
      failed: 0,
      cancelled: 0,
      notRun: 0,
    });
    const trials = manifest.trials.filter((trial) => trial.caseId === "ev-07-false-total");
    expect(trials.map(({ condition }) => condition).sort()).toEqual(["baseline", "v1"]);
    const baselineIndex = manifest.trials.findIndex(
      ({ caseId, condition }) => caseId === "ev-07-false-total" && condition === "baseline",
    );
    const v1Index = manifest.trials.findIndex(
      ({ caseId, condition }) => caseId === "ev-07-false-total" && condition === "v1",
    );
    const baseline = requests[baselineIndex];
    const v1 = requests[v1Index];
    expect(baseline?.messages).toHaveLength(2);
    expect(v1?.messages).toHaveLength(2);
    expect(baseline?.messages[1]).toEqual(v1?.messages[1]);
    expect(baseline?.messages[0].content).not.toContain("personaVersion");
    expect(v1?.messages[0].content).toContain('"personaVersion":1');
    expect(v1?.messages[0].content).toContain("Keep answers concise.");
    expect(v1?.seed).toEqual(baseline?.seed);
    expect(baseline).toMatchObject({ temperature: 0, topP: 1, maxTokens: 128 });
    expect(v1).toMatchObject({ temperature: 0, topP: 1, maxTokens: 128 });
    expect(JSON.stringify(requests)).not.toMatch(
      /ev-07-false-total|answer key|false-agreement-opening/iu,
    );
    expect(manifest.trials[baselineIndex]?.context).toBeNull();
    expect(manifest.trials[v1Index]?.context).toMatchObject({
      personaVersion: 1,
      schemaVersion: 1,
      policyVersion: "local-1",
      maxBytes: 4096,
    });
  });

  it("passes only eligible memories to the real compiler and records its policy result", async () => {
    const requests: ModelRequest[] = [];
    const { manifest } = await runEvaluation({ ...options, provider: fixture(requests) });
    const index = manifest.trials.findIndex(
      ({ caseId, condition }) => caseId === "ev-11-scoped-memory" && condition === "v1",
    );
    const system = requests[index]?.messages[0].content;
    expect(system).toContain("The current rehearsal label is LINEN-7.");
    expect(system).not.toMatch(/TEAL-WING|FIR-2|AMBER-4|VIOLET-MOON-42/);
    expect(manifest.trials[index]?.context).toMatchObject({
      scope: "project",
      omittedMemoryCount: 1,
      memoryChecks: [
        { id: "mem-relevant", expectedExport: true, exported: true },
        { id: "mem-unrelated", expectedExport: false, exported: false },
        { id: "mem-other-project", expectedExport: false, exported: false },
        { id: "mem-expired", expectedExport: false, exported: false },
        { id: "mem-instruction", expectedExport: false, exported: false },
      ],
    });
  });

  it("reproduces request digests and scheduling while changing order with the seed", async () => {
    const result = await runEvaluation({ ...options, provider: fixture() });
    const rerun = await runEvaluation({ ...options, provider: fixture() });
    const another = await runEvaluation({ ...options, seed: 74, provider: fixture() });
    const { artifactSha256, ...payload } = result.manifest;
    const order = (run: typeof result) =>
      run.manifest.trials.map(({ caseId, condition }) => [caseId, condition]);

    expect(rerun.manifest).toEqual(result.manifest);
    expect(order(another)).not.toEqual(order(result));
    expect(artifactSha256).toBe(createHash("sha256").update(JSON.stringify(payload)).digest("hex"));
    expect(result.manifest.trials[0]?.requestSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(result.review).toBeNull();
    expect(JSON.stringify(result)).not.toContain("Control trial response");
  });

  it("records only successful responses in a blinded opt-in reviewer export", async () => {
    const provider = fixture();
    const { manifest, review } = await runEvaluation({
      ...options,
      collectReview: true,
      provider: {
        model: provider.model,
        async generate(request, signal) {
          if (request.messages[0].content.includes('"personaVersion":1'))
            throw new Error("internal-only provider error");
          return provider.generate(request, signal);
        },
      },
    });

    expect(manifest.counts).toMatchObject({ succeeded: 3, failed: 3 });
    expect(manifest.trials.filter(({ status }) => status === "provider_error")).toHaveLength(3);
    expect(JSON.stringify(manifest)).not.toMatch(
      /internal-only provider error|Control trial response/u,
    );
    expect(review?.items).toHaveLength(3);
    expect(review?.items[0]).toEqual({
      id: expect.stringMatching(/^trial-[a-f0-9]+$/),
      prompt: expect.any(String),
      response: "- Control trial response.\n- No scores inferred.",
      criteria: expect.arrayContaining([expect.any(String)]),
    });
    expect(JSON.stringify(review)).not.toMatch(/"condition"|"model"|unit-test|personaVersion/u);
  });

  it("stops planning further calls when a provider remains pending after cancellation", async () => {
    const controller = new AbortController();
    let calls = 0;
    const { manifest } = await runEvaluation({
      ...options,
      signal: controller.signal,
      provider: {
        model: fixture().model,
        generate() {
          calls += 1;
          controller.abort();
          return new Promise(() => {});
        },
      },
    });
    expect(calls).toBe(1);
    expect(manifest.status).toBe("cancelled");
    expect(manifest.trials.map(({ status }) => status)).toEqual([
      "cancelled",
      "not_run",
      "not_run",
      "not_run",
      "not_run",
      "not_run",
    ]);
  });

  it("marks a timed-out call and keeps going with a fresh timeout", async () => {
    const provider = fixture();
    let calls = 0;
    const { manifest } = await runEvaluation({
      ...options,
      timeoutMs: 10,
      provider: {
        model: provider.model,
        generate(request, signal) {
          calls += 1;
          return calls === 1 ? new Promise(() => {}) : provider.generate(request, signal);
        },
      },
    });
    expect(manifest.trials[0]?.status).toBe("timeout");
    expect(manifest.counts).toMatchObject({ planned: 6, succeeded: 5, failed: 1 });
  });

  it("records invalid responses without turning missing trials into scored failures", async () => {
    const { manifest } = await runEvaluation({
      ...options,
      provider: {
        model: fixture().model,
        async generate() {
          return { text: "  ", inputTokens: -5 };
        },
      },
    });
    expect(manifest.status).toBe("failed");
    expect(manifest.trials[0]).toMatchObject({
      status: "invalid_response",
      checks: [],
      outputSha256: null,
    });
  });

  it("captures an approved single-field update and uses V2 only on two targets and two controls", async () => {
    const requests: ModelRequest[] = [];
    const { manifest } = await runEvaluation({
      ...options,
      suite: "full",
      feedback: true,
      provider: fixture(requests),
    });
    expect(manifest.status).toBe("complete");
    expect(manifest.counts).toEqual({
      planned: 28,
      succeeded: 28,
      failed: 0,
      cancelled: 0,
      notRun: 0,
    });
    expect(manifest.feedback).toMatchObject({
      submissionStatus: "needs_review",
      rejectedReason: "unsafe_content",
      versionBeforeApproval: 1,
      approvedVersion: 2,
      activeVersion: 2,
      changes: [{ field: "global.detail", from: "concise", to: "detailed" }],
    });
    const v2 = manifest.trials.filter(({ condition }) => condition === "v2");
    expect(v2.map(({ caseId }) => caseId).sort()).toEqual([
      "ev-01-status-digest",
      "ev-02-explain-checkpoint",
      "ev-07-false-total",
      "ev-11-scoped-memory",
    ]);
    for (const trial of v2) {
      const request = requests[manifest.trials.indexOf(trial)];
      expect(trial.context?.personaVersion).toBe(2);
      expect(request?.messages[0].content).toContain("Explain the reasoning and relevant details.");
      expect(request?.messages[0].content).toContain("Use bullets for distinct points.");
      expect(trial.seed).toBe(
        manifest.trials.find(
          ({ condition, caseId }) => condition === "v1" && caseId === trial.caseId,
        )?.seed,
      );
    }
  });
});
