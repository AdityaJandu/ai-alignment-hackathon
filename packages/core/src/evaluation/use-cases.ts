import { AppError } from "@persona-os/platform/errors";
import { type EvaluationRun, evaluationRunSchema } from "@persona-os/shared";
import { requireBrowser } from "../persona/model";
import type { Actor } from "../persona/ports";

export interface EvaluationStore {
  list(userId: string): Promise<EvaluationRun[]>;
  get(userId: string, runId: string): Promise<EvaluationRun | null>;
  save(userId: string, run: EvaluationRun): Promise<EvaluationRun>;
  remove(userId: string, runId: string): Promise<void>;
}

function consistent(run: EvaluationRun) {
  const { counts, trials, selection } = run;
  const cases = new Set(selection.caseIds);
  const seen = new Set<string>();
  let succeeded = 0;
  let failed = 0;
  let cancelled = 0;
  let notRun = 0;
  for (const trial of trials) {
    const key = JSON.stringify([trial.caseId, trial.repetition, trial.condition]);
    if (seen.has(key) || !cases.has(trial.caseId) || trial.repetition > selection.repetitions)
      return false;
    seen.add(key);
    if (trial.status === "ok") succeeded += 1;
    else if (trial.status === "cancelled") cancelled += 1;
    else if (trial.status === "not_run") notRun += 1;
    else failed += 1;
  }
  if (run.status === "complete" && (succeeded !== trials.length || selection.suite !== "full"))
    return false;
  for (const caseId of cases) {
    for (let repetition = 1; repetition <= selection.repetitions; repetition += 1) {
      if (
        !seen.has(JSON.stringify([caseId, repetition, "baseline"])) ||
        !seen.has(JSON.stringify([caseId, repetition, "v1"]))
      )
        return false;
    }
  }
  return (
    cases.size === selection.caseIds.length &&
    run.completedAt >= run.startedAt &&
    counts.planned === trials.length &&
    counts.succeeded === succeeded &&
    counts.failed === failed &&
    counts.cancelled === cancelled &&
    counts.notRun === notRun
  );
}

export function createEvaluationUseCases({
  store,
  digest,
}: {
  store: EvaluationStore;
  digest: (content: string) => string;
}) {
  return {
    async list(actor: Actor) {
      requireBrowser(actor);
      return (await store.list(actor.userId)).map(({ trials: _trials, ...run }) => run);
    },

    async get(actor: Actor, { runId }: { runId: string }) {
      requireBrowser(actor);
      const run = await store.get(actor.userId, runId);
      if (!run) throw AppError.notFound("Evaluation run unavailable.");
      return run;
    },

    async importRun(actor: Actor, { manifest }: { manifest: string }) {
      requireBrowser(actor);
      let value: unknown;
      try {
        value = JSON.parse(manifest);
      } catch {
        throw AppError.badRequest("Select an evaluation manifest in JSON format.");
      }
      const run = evaluationRunSchema.safeParse(value);
      if (!run.success || !consistent(run.data) || typeof value !== "object" || value === null) {
        throw AppError.badRequest("The synthetic evaluation manifest is invalid.");
      }
      // Read the original JSON property order for the runner's artifact digest.
      const source = Object.fromEntries(
        Object.entries(value).filter(([name]) => name !== "artifactSha256"),
      );
      if (digest(JSON.stringify(source)) !== run.data.artifactSha256) {
        throw AppError.badRequest("The evaluation artifact digest does not match.");
      }
      return store.save(actor.userId, run.data);
    },

    async remove(actor: Actor, { runId }: { runId: string }) {
      requireBrowser(actor);
      await store.remove(actor.userId, runId);
      return { removed: true as const };
    },
  };
}

export type EvaluationUseCases = ReturnType<typeof createEvaluationUseCases>;
