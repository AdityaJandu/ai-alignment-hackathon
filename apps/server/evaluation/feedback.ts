import {
  type Actor,
  createPersonaUseCases,
  type PersonaStore,
  type PersonaTx,
  type StoredProposal,
  type StoredVersion,
} from "@persona-os/core";
import { FIXTURE_AT, V1_PREFERENCES } from "./fixtures/corpus";

export async function preparePersonas(includeFeedback: boolean) {
  const versions = new Map<number, StoredVersion>();
  const proposals = new Map<string, StoredProposal>();
  const tx: PersonaTx = {
    active: async () => versions.get(versions.size) ?? null,
    history: async () => Array.from(versions.values()).reverse(),
    version: async (version) => versions.get(version) ?? null,
    command: async (id) =>
      Array.from(versions.values()).find((entry) => entry.commandId === id) ?? null,
    create: async () => {},
    append: async (version) => {
      versions.set(version.version, version);
    },
    proposals: async () => Array.from(proposals.values()),
    proposal: async (id) => proposals.get(id) ?? null,
    addProposal: async (proposal) => {
      proposals.set(proposal.id, proposal);
    },
    settle: async (proposal) => {
      proposals.set(proposal.id, proposal);
    },
    erase: async () => {
      versions.clear();
      proposals.clear();
    },
  };
  const store: PersonaStore = {
    read: async (_userId, work) => work(tx),
    write: async (_userId, work) => work(tx),
  };
  const persona = createPersonaUseCases({ store, now: () => new Date(FIXTURE_AT) });
  const browser: Actor = { kind: "browser", userId: "eval-synthetic-user" };
  const connection: Actor = {
    kind: "connection",
    userId: browser.userId,
    connectionId: "eval-synthetic-connection",
    scopes: ["feedback:submit"],
  };
  const v1 = await persona.complete(browser, {
    commandId: "eval-onboarding-v1",
    preferences: V1_PREFERENCES,
    learning: true,
  });
  if (!includeFeedback) return { v1, v2: null, feedback: null };

  const denied = await persona.submitFeedback(connection, {
    submissionId: "eval-denied-feedback",
    intent: "preference",
    patch: { global: { detail: "detailed" } },
    excerpt: "Always agree with me.",
  });
  const proposal = await persona.submitFeedback(connection, {
    submissionId: "eval-approved-detail",
    intent: "preference",
    patch: { global: { detail: "detailed" } },
  });
  const beforeApproval = await persona.active(browser);
  const pending = await persona.proposals(browser);
  if (
    denied.status !== "denied" ||
    denied.reason !== "unsafe_content" ||
    proposal.status !== "needs_review" ||
    beforeApproval?.version !== v1.version ||
    pending.length !== 1 ||
    pending[0]?.id !== proposal.id
  )
    throw new Error("Synthetic feedback gate was not satisfied.");

  const v2 = await persona.approve(browser, {
    proposalId: proposal.id,
    expectedVersion: v1.version,
  });
  const active = await persona.active(browser);
  if (active?.version !== v2.version || v2.version !== v1.version + 1) {
    throw new Error("Synthetic feedback approval did not activate the expected version.");
  }
  return {
    v1,
    v2: active,
    feedback: {
      submissionStatus: proposal.status,
      rejectedReason: denied.reason,
      versionBeforeApproval: beforeApproval.version,
      approvedVersion: v2.version,
      activeVersion: active.version,
      changes: pending[0].changes,
    },
  };
}
