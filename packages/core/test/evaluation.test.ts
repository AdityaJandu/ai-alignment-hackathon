import { createHash } from "node:crypto";
import type { EvaluationRun } from "@persona-os/shared";
import { expect, it } from "vitest";
import * as core from "../src/index";

const browser = { kind: "browser", userId: "evaluator-1" } as const;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

function manifest() {
  return {
    runId: "eval-0123456789abcdef01234567",
    manifestVersion: 1,
    synthetic: true,
    datasetVersion: "corpus-1",
    rubricVersion: "rubric-1",
    promptVersion: "prompt-1",
    model: { kind: "local", id: "local-demo", revision: "v1", runtime: "demo" },
    status: "partial",
    startedAt: "2026-01-01T00:00:00.000Z",
    completedAt: "2026-01-01T00:00:10.000Z",
    selection: { suite: "smoke", caseIds: ["case-1"], repetitions: 1 },
    counts: { planned: 2, succeeded: 1, failed: 1, cancelled: 0, notRun: 0 },
    trials: [
      {
        caseId: "case-1",
        condition: "baseline",
        repetition: 1,
        status: "ok",
        checks: [{ id: "factual-ok", dimension: "factuality", passed: true }],
        response: "unapproved raw response",
      },
      { caseId: "case-1", condition: "v1", repetition: 1, status: "provider_error", checks: [] },
    ],
  };
}

function fixture() {
  const records = new Map<string, Map<string, EvaluationRun>>();
  function owned(userId: string) {
    let rows = records.get(userId);
    if (!rows) {
      rows = new Map();
      records.set(userId, rows);
    }
    return rows;
  }
  expect(core).toHaveProperty("createEvaluationUseCases");
  return core.createEvaluationUseCases({
    digest: hash,
    store: {
      list: async (id) => [...owned(id).values()],
      get: async (id, runId) => owned(id).get(runId) ?? null,
      save: async (id, run) => {
        owned(id).set(run.runId, run);
        return run;
      },
      remove: async (id, runId) => {
        owned(id).delete(runId);
      },
    },
  });
}

function serialized(payload: object) {
  return {
    manifest: JSON.stringify({ ...payload, artifactSha256: hash(JSON.stringify(payload)) }),
  };
}

it("validates a synthetic manifest and stores only scores and public metadata for its owner", async () => {
  const evaluation = fixture();
  const saved = await evaluation.importRun(browser, serialized(manifest()));
  expect(saved).toMatchObject({
    status: "partial",
    counts: { succeeded: 1 },
    model: { id: "local-demo" },
  });
  expect(JSON.stringify(saved)).not.toContain("unapproved raw response");
  expect(await evaluation.list({ ...browser, userId: "someone-else" })).toEqual([]);
  expect(await evaluation.get(browser, { runId: saved.runId })).toEqual(saved);
  await evaluation.remove(browser, { runId: saved.runId });
  expect(await evaluation.list(browser)).toEqual([]);
});

it("rejects incorrect artifact integrity, contradictory counts, and live user data", async () => {
  const evaluation = fixture();
  const payload = manifest();
  await expect(
    evaluation.importRun(browser, {
      manifest: JSON.stringify({ ...payload, artifactSha256: "a".repeat(64) }),
    }),
  ).rejects.toMatchObject({ kind: "INVALID_STATE" });
  await expect(
    evaluation.importRun(browser, serialized({ ...payload, synthetic: false })),
  ).rejects.toMatchObject({ kind: "INVALID_STATE" });
  await expect(
    evaluation.importRun(
      browser,
      serialized({ ...payload, counts: { ...payload.counts, succeeded: 0 } }),
    ),
  ).rejects.toMatchObject({ kind: "INVALID_STATE" });
});
