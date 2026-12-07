import { AppError } from "@persona-os/platform/errors";
import {
  type approveSchema,
  type FeedbackReceipt,
  patchSchema,
  type proposalIdSchema,
  type submitFeedbackSchema,
} from "@persona-os/shared";
import type { z } from "zod";
import {
  append,
  applyPatch,
  current,
  diffPreferences,
  requireBrowser,
  requireCapability,
  snapshot,
} from "../persona/model";
import type { Actor, PersonaStore, StoredProposal } from "../persona/ports";
import type { Policy } from "../policy/local";

const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

function expired(proposal: StoredProposal, now: Date) {
  return proposal.status === "needs_review" && Date.parse(proposal.expiresAt) <= now.getTime();
}

function receipt(proposal: StoredProposal, now: Date): FeedbackReceipt {
  return {
    id: proposal.id,
    baseVersion: proposal.baseVersion,
    status: expired(proposal, now) ? "expired" : proposal.status,
  };
}

export function feedbackUseCases(store: PersonaStore, policy: Policy, clock: () => Date) {
  return {
    async submitFeedback(
      actor: Actor,
      input: z.output<typeof submitFeedbackSchema>,
      signal?: AbortSignal,
    ): Promise<FeedbackReceipt> {
      requireCapability(actor, "feedback:submit");
      signal?.throwIfAborted();
      if (actor.kind === "evaluation") throw AppError.forbidden();
      if (input.excerpt !== undefined && !policy.note(input.excerpt).allowed) {
        return { status: "denied", reason: "unsafe_content" };
      }
      if (input.intent === "factual" || input.intent === "temporary") return { status: "recorded" };
      if (input.intent !== "preference" || !input.patch)
        return { status: "denied", reason: "needs_clarification" };
      const patch = patchSchema.safeParse(input.patch);
      if (!patch.success) return { status: "denied", reason: "unsafe_content" };
      const connectionId = actor.kind === "connection" ? actor.connectionId : null;
      const fingerprint = JSON.stringify([actor.kind, connectionId, patch.data]);
      const now = clock();
      return store.write(actor.userId, async (tx) => {
        signal?.throwIfAborted();
        const past = await tx.proposal(input.submissionId);
        if (past) {
          if (past.fingerprint !== fingerprint)
            throw AppError.conflict("This request key was already used for another change.");
          return receipt(past, now);
        }
        const active = await current(tx);
        if (!active.learning) return { status: "denied", reason: "consent_required" };
        const checked = policy.preferences(applyPatch(active.preferences, patch.data));
        if (!checked.allowed) return { status: "denied", reason: "unsafe_content" };
        const changes = diffPreferences(active.preferences, checked.value);
        if (!changes.length) return { status: "recorded" };
        const proposal: StoredProposal = {
          id: input.submissionId,
          fingerprint,
          channel: actor.kind,
          connectionId,
          baseVersion: active.version,
          patch: patch.data,
          changes,
          policyVersion: policy.version,
          createdAt: now.toISOString(),
          expiresAt: new Date(now.getTime() + THIRTY_DAYS).toISOString(),
          status: "needs_review",
          appliedVersion: null,
        };
        signal?.throwIfAborted();
        await tx.addProposal(proposal);
        signal?.throwIfAborted();
        return receipt(proposal, now);
      });
    },

    async proposals(actor: Actor) {
      requireBrowser(actor);
      const now = clock();
      return store.read(actor.userId, async (tx) => {
        const active = await tx.active();
        return (await tx.proposals()).map((proposal) => ({
          id: proposal.id,
          channel: proposal.channel,
          changes: proposal.changes,
          baseVersion: proposal.baseVersion,
          createdAt: proposal.createdAt,
          appliedVersion: proposal.appliedVersion,
          status: expired(proposal, now)
            ? ("expired" as const)
            : proposal.status === "needs_review" &&
                (active?.version !== proposal.baseVersion ||
                  proposal.policyVersion !== policy.version)
              ? ("stale" as const)
              : proposal.status,
        }));
      });
    },

    async approve(actor: Actor, input: z.output<typeof approveSchema>) {
      requireBrowser(actor);
      const now = clock();
      return store.write(actor.userId, async (tx) => {
        const proposal = await tx.proposal(input.proposalId);
        if (!proposal) throw AppError.notFound("Proposal unavailable.");
        if (proposal.appliedVersion !== null && input.expectedVersion === proposal.baseVersion) {
          const applied = await tx.version(proposal.appliedVersion);
          if (applied) return snapshot(applied);
        }
        if (
          proposal.status !== "needs_review" ||
          expired(proposal, now) ||
          proposal.baseVersion !== input.expectedVersion ||
          proposal.policyVersion !== policy.version
        ) {
          throw AppError.conflict("This proposal needs a new review.");
        }
        const active = await current(tx, input.expectedVersion);
        if (!active.learning) throw AppError.forbidden("Learning proposals are disabled.");
        const commandId = `feedback:${proposal.id}`;
        const version = await append(tx, policy, now, {
          commandId,
          fingerprint: proposal.fingerprint,
          baseVersion: active.version,
          preferences: applyPatch(active.preferences, proposal.patch),
          learning: active.learning,
          source: "feedback",
        });
        await tx.settle({ ...proposal, status: "approved", appliedVersion: version.version });
        return version;
      });
    },

    async reject(actor: Actor, input: z.output<typeof proposalIdSchema>) {
      requireBrowser(actor);
      const now = clock();
      return store.write(actor.userId, async (tx) => {
        const proposal = await tx.proposal(input.proposalId);
        if (!proposal) throw AppError.notFound("Proposal unavailable.");
        if (proposal.status === "approved")
          throw AppError.conflict("This proposal was already approved.");
        if (proposal.status === "rejected" || expired(proposal, now)) return receipt(proposal, now);
        const rejected = { ...proposal, status: "rejected" as const };
        await tx.settle(rejected);
        return receipt(rejected, now);
      });
    },
  };
}
