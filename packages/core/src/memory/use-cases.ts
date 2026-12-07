import { AppError } from "@persona-os/platform/errors";
import type {
  contextInputSchema,
  MemoryDraft,
  MemoryRecord,
  memoryApprovalSchema,
  memoryCorrectionSchema,
  memoryIdSchema,
  memoryProposalSchema,
  ProjectScope,
} from "@persona-os/shared";
import type { z } from "zod";
import { requireBrowser } from "../persona/model";
import type { Actor } from "../persona/ports";
import { localPolicy, type Policy } from "../policy/local";
import type { MemoryStore, MemoryTx, StoredMemory } from "./ports";

const DAY = 24 * 60 * 60 * 1000;
const REVIEW_WINDOW = 30 * DAY;
const EPISODIC_WINDOW = 90 * DAY;

function requireConsent(consent: boolean) {
  if (consent !== true) throw AppError.badRequest("Explicit memory consent is required.");
}

async function requireProject(tx: MemoryTx, projectId: string | null) {
  if (projectId !== null && !(await tx.project(projectId))) throw AppError.forbidden();
}

async function ownedMemory(tx: MemoryTx, id: string) {
  const record = await tx.find(id);
  if (!record) throw AppError.notFound("Memory unavailable.");
  return record;
}

function checkedNote(policy: Policy, text: string) {
  const decision = policy.note(text);
  if (!decision.allowed) throw AppError.badRequest("This text cannot be saved as memory.");
  return decision.value;
}

function view(record: StoredMemory, now: Date): MemoryRecord {
  const {
    id,
    projectId,
    text,
    kind,
    task,
    confidence,
    source,
    createdAt,
    approvedAt,
    expiresAt,
    supersededBy,
  } = record;
  const reviewUntil = approvedAt
    ? null
    : new Date(Math.min(createdAt.getTime() + REVIEW_WINDOW, expiresAt?.getTime() ?? Infinity));
  const expired =
    (expiresAt !== null && expiresAt <= now) || (reviewUntil !== null && reviewUntil <= now);

  return {
    id,
    projectId,
    text,
    kind,
    task,
    confidence,
    source,
    status: supersededBy ? "superseded" : expired ? "expired" : approvedAt ? "approved" : "pending",
    createdAt: createdAt.toISOString(),
    approvedAt: approvedAt?.toISOString() ?? null,
    expiresAt: expiresAt?.toISOString() ?? null,
    reviewUntil: reviewUntil?.toISOString() ?? null,
  };
}

async function addDraft(
  tx: MemoryTx,
  draft: MemoryDraft,
  projectId: string | null,
  now: Date,
  policy: Policy,
) {
  const text = checkedNote(policy, draft.text);
  const expiresAt = draft.expiresAt
    ? new Date(draft.expiresAt)
    : draft.kind === "episodic"
      ? new Date(now.getTime() + EPISODIC_WINDOW)
      : null;
  if (expiresAt && !(expiresAt > now)) throw AppError.badRequest("Choose an expiry in the future.");
  if (await tx.find(draft.id)) throw AppError.conflict("This memory ID is already in use.");

  const record: StoredMemory = {
    id: draft.id,
    projectId,
    text,
    kind: draft.kind,
    task: draft.task,
    confidence: draft.confidence,
    source: "user",
    sensitivity: "standard",
    createdAt: now,
    approvedAt: null,
    expiresAt,
    supersededBy: null,
    policyVersion: policy.version,
  };
  await tx.insert(record);
  return view(record, now);
}

export function createMemoryUseCases({
  store,
  now,
  policy = localPolicy,
}: {
  store: MemoryStore;
  now: () => Date;
  policy?: Policy;
}) {
  return {
    async list(actor: Actor) {
      requireBrowser(actor);
      return store.read(actor.userId, async (tx) => {
        const asOf = now();
        return {
          records: (await tx.list()).map((record) => view(record, asOf)),
          projects: await tx.projects(),
        };
      });
    },

    async detail(actor: Actor, { id }: z.output<typeof memoryIdSchema>) {
      requireBrowser(actor);
      return store.read(actor.userId, async (tx) => view(await ownedMemory(tx, id), now()));
    },

    async createProject(actor: Actor, { id, label }: ProjectScope) {
      requireBrowser(actor);
      const project = { id, label: checkedNote(policy, label) };
      return store.write(actor.userId, async (tx) => {
        if (!(await tx.hasProfile())) throw AppError.notFound("Complete onboarding first.");
        const existing = await tx.project(id);
        if (existing?.label === project.label) return existing;
        if (existing) throw AppError.conflict("This project ID is already in use.");
        await tx.insertProject(project);
        return project;
      });
    },

    async deleteProject(actor: Actor, { id }: z.output<typeof memoryIdSchema>) {
      requireBrowser(actor);
      await store.write(actor.userId, async (tx) => {
        if (!(await tx.deleteProject(id))) throw AppError.notFound("Project unavailable.");
      });
    },

    async propose(actor: Actor, draft: z.output<typeof memoryProposalSchema>) {
      requireBrowser(actor);
      requireConsent(draft.consent);
      return store.write(actor.userId, async (tx) => {
        if (!(await tx.hasProfile())) throw AppError.notFound("Complete onboarding first.");
        await requireProject(tx, draft.projectId);
        return addDraft(tx, draft, draft.projectId, now(), policy);
      });
    },

    async approve(actor: Actor, { id, consent }: z.output<typeof memoryApprovalSchema>) {
      requireBrowser(actor);
      requireConsent(consent);
      return store.write(actor.userId, async (tx) => {
        const record = await ownedMemory(tx, id);
        const asOf = now();
        const entry = view(record, asOf);
        if (
          entry.status === "expired" ||
          entry.status === "superseded" ||
          record.sensitivity !== "standard"
        ) {
          throw AppError.conflict("This memory is unavailable for approval.");
        }
        if (checkedNote(policy, record.text) !== record.text)
          throw AppError.conflict("Review a correction before approving this memory.");
        if (entry.status === "approved") return entry;

        const changes = { approvedAt: asOf, policyVersion: policy.version };
        await tx.approve(id, changes);
        return view({ ...record, ...changes }, asOf);
      });
    },

    async correct(
      actor: Actor,
      { id, replacementId, ...draft }: z.output<typeof memoryCorrectionSchema>,
    ) {
      requireBrowser(actor);
      requireConsent(draft.consent);
      return store.write(actor.userId, async (tx) => {
        const prior = await ownedMemory(tx, id);
        if (prior.supersededBy) throw AppError.conflict("This memory already has a correction.");
        const replacement = await addDraft(
          tx,
          { id: replacementId, ...draft },
          prior.projectId,
          now(),
          policy,
        );
        await tx.supersede(id, replacementId);
        return replacement;
      });
    },

    async delete(actor: Actor, { id }: z.output<typeof memoryIdSchema>) {
      requireBrowser(actor);
      await store.write(actor.userId, async (tx) => {
        if (!(await tx.delete(id))) throw AppError.notFound("Memory unavailable.");
      });
    },

    contextMemory(actor: Actor, input: z.output<typeof contextInputSchema>) {
      return store.read(actor.userId, (tx) => selectContextMemory(tx, actor, input, now(), policy));
    },
  };
}

export type MemoryUseCases = ReturnType<typeof createMemoryUseCases>;

export async function selectContextMemory(
  tx: MemoryTx,
  actor: Actor,
  input: z.output<typeof contextInputSchema>,
  asOf: Date,
  policy: Policy = localPolicy,
): Promise<readonly string[]> {
  const projectId = input.projectId ?? null;
  if (
    actor.kind === "evaluation" ||
    (actor.kind === "connection" &&
      !(actor.scopes.includes("memory:read") && actor.scopes.includes("persona:read")))
  ) {
    if (projectId !== null) throw AppError.forbidden();
    return [];
  }

  await requireProject(tx, projectId);
  const candidates = await tx.candidates({ projectId, task: input.task, asOf });
  candidates.sort(
    (left, right) =>
      Number(right.task === input.task) - Number(left.task === input.task) ||
      right.createdAt.getTime() - left.createdAt.getTime() ||
      Number(right.confidence === "high") - Number(left.confidence === "high") ||
      left.id.localeCompare(right.id),
  );

  const snippets: string[] = [];
  for (const record of candidates) {
    const result = policy.note(record.text);
    if (!result.allowed) continue;
    snippets.push(result.value);
    if (snippets.length === 3) break;
  }
  return snippets;
}
