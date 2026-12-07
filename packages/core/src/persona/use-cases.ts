import { AppError } from "@persona-os/platform/errors";
import type {
  ContextResult,
  completeSchema,
  contextInputSchema,
  restoreSchema,
  updateSchema,
  versionInputSchema,
} from "@persona-os/shared";
import type { z } from "zod";
import { feedbackUseCases } from "../feedback/use-cases";
import { localPolicy, type Policy } from "../policy/local";
import { compileContext } from "./context";
import {
  append,
  applyPatch,
  current,
  diffPreferences,
  replay,
  requireBrowser,
  requireCapability,
  snapshot,
  summary,
  verifiedPreferences,
} from "./model";
import type { Actor, PersonaStore, StoredVersion } from "./ports";

type ContextSource = (
  actor: Actor,
  input: z.output<typeof contextInputSchema>,
) => Promise<{
  active: StoredVersion | null;
  memories: readonly string[];
}>;

export function createPersonaUseCases({
  store,
  now,
  policy = localPolicy,
  contextSource,
}: {
  store: PersonaStore;
  now: () => Date;
  policy?: Policy;
  contextSource?: ContextSource;
}) {
  return {
    async complete(actor: Actor, input: z.output<typeof completeSchema>) {
      requireBrowser(actor);
      const preferences = verifiedPreferences(policy, input.preferences);
      const fingerprint = JSON.stringify(["onboarding", preferences, input.learning]);
      return store.write(actor.userId, async (tx) => {
        const past = await replay(tx, input.commandId, fingerprint);
        if (past) return snapshot(past);
        const active = await tx.active();
        if (active) {
          if (active.fingerprint === fingerprint) return snapshot(active);
          throw AppError.conflict("This profile is already set up.");
        }
        const time = now();
        await tx.create(time.toISOString());
        return append(tx, policy, time, {
          commandId: input.commandId,
          fingerprint,
          baseVersion: null,
          source: "onboarding",
          preferences,
          learning: input.learning,
        });
      });
    },

    async active(actor: Actor) {
      requireBrowser(actor);
      return store.read(actor.userId, async (tx) => {
        const active = await tx.active();
        return active ? snapshot(active) : null;
      });
    },

    async history(actor: Actor) {
      requireBrowser(actor);
      return store.read(actor.userId, async (tx) => (await tx.history()).map(summary));
    },

    async update(actor: Actor, input: z.output<typeof updateSchema>) {
      requireBrowser(actor);
      const fingerprint = JSON.stringify([
        "edit",
        input.expectedVersion,
        input.patch,
        input.learning,
      ]);
      return store.write(actor.userId, async (tx) => {
        const past = await replay(tx, input.commandId, fingerprint);
        if (past) return snapshot(past);
        const active = await current(tx, input.expectedVersion);
        return append(tx, policy, now(), {
          commandId: input.commandId,
          fingerprint,
          baseVersion: active.version,
          source: "edit",
          preferences: input.patch
            ? applyPatch(active.preferences, input.patch)
            : active.preferences,
          learning: input.learning ?? active.learning,
        });
      });
    },

    async diff(actor: Actor, input: z.output<typeof versionInputSchema>) {
      requireBrowser(actor);
      return store.read(actor.userId, async (tx) => {
        const active = await current(tx);
        const prior = await tx.version(input.version);
        if (!prior) throw AppError.notFound("Version unavailable.");
        return diffPreferences(active.preferences, prior.preferences);
      });
    },

    async restore(actor: Actor, input: z.output<typeof restoreSchema>) {
      requireBrowser(actor);
      const fingerprint = JSON.stringify(["restore", input.expectedVersion, input.version]);
      return store.write(actor.userId, async (tx) => {
        const past = await replay(tx, input.commandId, fingerprint);
        if (past) return snapshot(past);
        const active = await current(tx, input.expectedVersion);
        const prior = await tx.version(input.version);
        if (!prior) throw AppError.notFound("Version unavailable.");
        return append(tx, policy, now(), {
          commandId: input.commandId,
          fingerprint,
          baseVersion: active.version,
          source: "restore",
          preferences: prior.preferences,
          learning: active.learning,
        });
      });
    },

    async context(
      actor: Actor,
      input: z.output<typeof contextInputSchema>,
    ): Promise<ContextResult> {
      requireCapability(actor, "persona:read");
      if (input.projectId && !contextSource) throw AppError.forbidden();
      const { active, memories } = contextSource
        ? await contextSource(actor, input)
        : { active: await store.read(actor.userId, (tx) => tx.active()), memories: [] };
      if (!active) return { status: "no_profile" };
      return compileContext(snapshot(active), input.task, now(), {
        policy,
        ...(input.projectId ? { projectId: input.projectId } : {}),
        memories,
      });
    },

    async erase(actor: Actor) {
      requireBrowser(actor);
      await store.write(actor.userId, (tx) => tx.erase());
    },

    ...feedbackUseCases(store, policy, now),
  };
}

export type PersonaUseCases = ReturnType<typeof createPersonaUseCases>;
