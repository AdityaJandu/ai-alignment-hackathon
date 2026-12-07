import { z } from "zod";

const label = z
  .string()
  .min(1)
  .max(140)
  .regex(/^[A-Za-z0-9_ ./+:@-]+$/);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const runId = z.string().regex(/^eval-[a-f0-9]{24}$/);
const count = z.int().min(0).max(160);

export const evaluationIdSchema = z.strictObject({ runId });
export const evaluationImportSchema = z.strictObject({ manifest: z.string().max(250_000) });
export const evaluationRunSchema = z.object({
  runId,
  manifestVersion: z.literal(1),
  synthetic: z.literal(true),
  datasetVersion: label,
  rubricVersion: label,
  promptVersion: label,
  artifactSha256: hash,
  model: z.object({
    kind: z.enum(["fixture", "local", "hosted"]),
    id: label,
    revision: label,
    runtime: label,
  }),
  status: z.enum(["complete", "partial", "failed", "cancelled"]),
  startedAt: z.iso.datetime(),
  completedAt: z.iso.datetime(),
  selection: z.object({
    suite: z.enum(["smoke", "full"]),
    caseIds: z.array(label).min(1).max(32),
    repetitions: z.int().min(1).max(2),
  }),
  counts: z.object({
    planned: count,
    succeeded: count,
    failed: count,
    cancelled: count,
    notRun: count,
  }),
  trials: z
    .array(
      z.object({
        caseId: label,
        condition: z.enum(["baseline", "v1", "v2"]),
        repetition: z.int().min(1).max(2),
        status: z.enum([
          "ok",
          "provider_error",
          "invalid_response",
          "context_error",
          "timeout",
          "cancelled",
          "not_run",
        ]),
        checks: z.array(z.object({ id: label, dimension: label, passed: z.boolean() })).max(20),
      }),
    )
    .min(1)
    .max(160),
});
export type EvaluationRun = z.output<typeof evaluationRunSchema>;
