import { z } from "zod";

export const SCHEMA_VERSION = 1;
export const MAX_CONTEXT_BYTES = 4096;

export const globalPreferences = z.strictObject({
  detail: z.enum(["concise", "balanced", "detailed"]).optional(),
  tone: z.enum(["direct", "neutral", "warm"]).optional(),
  disagreement: z.enum(["tactful", "direct", "evidence-first"]).optional(),
  clarify: z.enum(["when-blocked", "early"]).optional(),
  format: z.enum(["bullets", "prose"]).optional(),
});
export const codingPreferences = z.strictObject({
  testing: z.enum(["targeted", "test-first"]).optional(),
  workflow: z.enum(["minimal", "stepwise"]).optional(),
  language: z.enum(["TypeScript", "JavaScript", "Python", "Rust", "Go", "Java", "SQL"]).optional(),
});

export const preferencesSchema = z.strictObject({
  global: globalPreferences.default({}),
  coding: codingPreferences.default({}),
});
export type Preferences = z.output<typeof preferencesSchema>;

export const patchSchema = z
  .strictObject({
    global: z
      .strictObject({
        detail: globalPreferences.shape.detail.nullable(),
        tone: globalPreferences.shape.tone.nullable(),
        disagreement: globalPreferences.shape.disagreement.nullable(),
        clarify: globalPreferences.shape.clarify.nullable(),
        format: globalPreferences.shape.format.nullable(),
      })
      .optional(),
    coding: z
      .strictObject({
        testing: codingPreferences.shape.testing.nullable(),
        workflow: codingPreferences.shape.workflow.nullable(),
        language: codingPreferences.shape.language.nullable(),
      })
      .optional(),
  })
  .refine(
    (patch) =>
      Object.values(patch).some((group) =>
        Object.values(group ?? {}).some((value) => value !== undefined),
      ),
    "Select at least one preference",
  );
export type PreferencePatch = z.output<typeof patchSchema>;

export const commandIdSchema = z
  .string()
  .min(8)
  .max(80)
  .regex(/^[A-Za-z0-9_-]+$/);
export const versionSchema = z.int().min(1).max(2147483647);
export const completeSchema = z.strictObject({
  commandId: commandIdSchema,
  preferences: preferencesSchema,
  learning: z.boolean(),
});
export const updateSchema = z
  .strictObject({
    commandId: commandIdSchema,
    expectedVersion: versionSchema,
    patch: patchSchema.optional(),
    learning: z.boolean().optional(),
  })
  .refine((input) => input.patch !== undefined || input.learning !== undefined, "Select a change");
export const versionInputSchema = z.strictObject({ version: versionSchema });
export const restoreSchema = versionInputSchema.extend({
  commandId: commandIdSchema,
  expectedVersion: versionSchema,
});

export const taskSchema = z.enum(["general", "coding", "review", "research"]);
export type Task = z.output<typeof taskSchema>;
export const contextInputSchema = z.strictObject({
  task: taskSchema,
  projectId: z.uuid().optional(),
  knownPersonaVersion: versionSchema.optional(),
});
export const contextEnvelopeSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  personaVersion: versionSchema,
  policyVersion: z.string().min(1).max(40),
  scope: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("personal") }),
    z.strictObject({ kind: z.literal("project"), projectId: z.uuid() }),
  ]),
  task: taskSchema,
  generatedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  maxContextBytes: z.literal(MAX_CONTEXT_BYTES),
  preferences: preferencesSchema,
  guidance: z.array(z.string()).max(12),
  memories: z
    .array(
      z.strictObject({
        text: z.string().max(800),
        source: z.literal("user"),
      }),
    )
    .max(3),
  omittedMemoryCount: z.int().nonnegative(),
});
export type ContextEnvelope = z.output<typeof contextEnvelopeSchema>;
export const contextResultSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("no_profile") }),
  z.strictObject({ status: z.literal("ready"), envelope: contextEnvelopeSchema }),
]);
export type ContextResult = z.output<typeof contextResultSchema>;

export const reasonSchema = z.enum(["consent_required", "needs_clarification", "unsafe_content"]);
export type Reason = z.output<typeof reasonSchema>;
export const submitFeedbackSchema = z.strictObject({
  submissionId: commandIdSchema,
  intent: z.enum(["preference", "factual", "temporary", "unclear"]),
  patch: patchSchema.optional(),
  excerpt: z.string().max(500).optional(),
});
export const proposalIdSchema = z.strictObject({ proposalId: commandIdSchema });
export const approveSchema = proposalIdSchema.extend({ expectedVersion: versionSchema });
export const feedbackReceiptSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("recorded") }),
  z.strictObject({ status: z.literal("denied"), reason: reasonSchema }),
  z.strictObject({
    status: z.enum(["needs_review", "approved", "rejected", "expired"]),
    id: commandIdSchema,
    baseVersion: versionSchema,
  }),
]);
export type FeedbackReceipt = z.output<typeof feedbackReceiptSchema>;

export const capabilities = z.enum(["persona:read", "feedback:submit", "memory:read"]);
export type Capability = z.output<typeof capabilities>;

export type PreferenceChange = { field: string; from: string | null; to: string | null };
export type VersionSource = "onboarding" | "edit" | "feedback" | "restore";
export type VersionSummary = {
  version: number;
  source: VersionSource;
  createdAt: string;
  policyVersion: string;
};
export type PersonaSnapshot = VersionSummary & {
  schemaVersion: typeof SCHEMA_VERSION;
  preferences: Preferences;
  learning: boolean;
};

export const connectionIdSchema = z.strictObject({ id: z.string().regex(/^[A-Za-z0-9_-]{22}$/) });
export const issueConnectionSchema = z.strictObject({
  label: z.string().trim().min(1).max(60),
  scopes: z
    .array(capabilities)
    .min(1)
    .max(3)
    .transform((values) => [...new Set(values)].sort()),
});
export type Connection = {
  id: string;
  label: string;
  scopes: Capability[];
  issuedAt: string;
  expiresAt: string;
  revokedAt: string | null;
};

export const eraseSchema = z.strictObject({ confirmation: z.literal("erase") });
