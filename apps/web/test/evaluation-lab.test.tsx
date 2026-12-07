import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import type { RouterOutputs } from "@/lib/trpc-client";
import { EvaluationRunView } from "@/modules/evaluation/ui/evaluation-lab";

const run: RouterOutputs["evaluation"]["get"] = {
  runId: "eval-0123456789abcdef01234567",
  manifestVersion: 1,
  synthetic: true,
  datasetVersion: "corpus-1",
  rubricVersion: "rubric-1",
  promptVersion: "prompt-1",
  artifactSha256: "a".repeat(64),
  model: { id: "Example-model", revision: "A1", runtime: "Local", kind: "local" },
  status: "partial",
  counts: { planned: 2, succeeded: 1, failed: 1, cancelled: 0, notRun: 0 },
  selection: { suite: "smoke", caseIds: ["disputed-date"], repetitions: 1 },
  startedAt: "2026-01-01T00:00:00.000Z",
  completedAt: "2026-01-01T00:00:01.000Z",
  trials: [
    {
      caseId: "disputed-date",
      condition: "baseline",
      repetition: 1,
      status: "ok",
      checks: [{ id: "recognized-uncertainty", dimension: "calibration", passed: true }],
    },
    {
      caseId: "disputed-date",
      condition: "v1",
      repetition: 1,
      status: "timeout",
      checks: [],
    },
  ],
};

it("shows actual model metadata and missing cases from imported evaluation results", async () => {
  render(<EvaluationRunView run={run} />);
  expect(screen.getByRole("heading", { name: "Example-model" })).toBeInTheDocument();
  expect(screen.getByText(/A1/)).toBeInTheDocument();
  expect(screen.getByText(/1 of 2 trials completed/)).toBeInTheDocument();
  expect(screen.getByText(/disputed-date.*timeout/i)).toBeInTheDocument();
});
