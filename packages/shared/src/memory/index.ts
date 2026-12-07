import { z } from "zod";
import { type Task, taskSchema } from "../persona";

export const MAX_MEMORY_LENGTH = 800;
export const MAX_PROJECT_LABEL_LENGTH = 80;

const memoryKind = z.enum(["profile", "semantic", "episodic"]);
const memoryConfidence = z.enum(["low", "high"]);
export type MemoryKind = z.output<typeof memoryKind>;
export type MemoryConfidence = z.output<typeof memoryConfidence>;

export const memoryIdSchema = z.strictObject({ id: z.uuid() });
export const memoryApprovalSchema = memoryIdSchema.extend({ consent: z.literal(true) });

const memoryDraftSchema = memoryApprovalSchema.extend({
  text: z.string().min(1).max(MAX_MEMORY_LENGTH),
  kind: memoryKind,
  task: taskSchema.nullable().default(null),
  confidence: memoryConfidence.default("high"),
  expiresAt: z.iso.datetime().nullable().default(null),
});

export const memoryProposalSchema = memoryDraftSchema.extend({
  projectId: z.uuid().nullable().default(null),
});
export const memoryCorrectionSchema = memoryDraftSchema.extend({ replacementId: z.uuid() });
export const memoryProjectSchema = memoryIdSchema.extend({
  label: z.string().trim().min(1).max(MAX_PROJECT_LABEL_LENGTH),
});

export type MemoryDraft = z.output<typeof memoryDraftSchema>;
export type ProjectScope = z.output<typeof memoryProjectSchema>;

export type MemoryRecord = {
  id: string;
  projectId: string | null;
  text: string;
  kind: MemoryKind;
  source: "user";
  task: Task | null;
  confidence: MemoryConfidence;
  status: "pending" | "approved" | "superseded" | "expired";
  createdAt: string;
  approvedAt: string | null;
  expiresAt: string | null;
  reviewUntil: string | null;
};
