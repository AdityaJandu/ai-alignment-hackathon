import { AppError } from "@persona-os/platform/errors";
import {
  type Capability,
  type PersonaSnapshot,
  type PreferenceChange,
  type PreferencePatch,
  type Preferences,
  preferencesSchema,
  SCHEMA_VERSION,
  type VersionSummary,
} from "@persona-os/shared";
import type { Policy } from "../policy/local";
import type { Actor, PersonaTx, StoredVersion } from "./ports";

export function requireBrowser(actor: Actor) {
  if (actor.kind !== "browser")
    throw AppError.forbidden("Review and account changes require a browser session.");
}

export function requireCapability(actor: Actor, capability: Capability) {
  if (actor.kind === "connection" && !actor.scopes.includes(capability)) throw AppError.forbidden();
}

export function applyPatch(current: Preferences, patch: PreferencePatch): Preferences {
  const global = { ...current.global, ...patch.global };
  const coding = { ...current.coding, ...patch.coding };
  return preferencesSchema.parse({
    global: Object.fromEntries(Object.entries(global).filter(([, value]) => value != null)),
    coding: Object.fromEntries(Object.entries(coding).filter(([, value]) => value != null)),
  });
}

export function diffPreferences(from: Preferences, to: Preferences): PreferenceChange[] {
  const changes: PreferenceChange[] = [];
  for (const group of ["global", "coding"] as const) {
    const before: Record<string, string | undefined> = from[group];
    const after: Record<string, string | undefined> = to[group];
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (before[key] !== after[key])
        changes.push({
          field: `${group}.${key}`,
          from: before[key] ?? null,
          to: after[key] ?? null,
        });
    }
  }
  return changes;
}

export function summary(version: StoredVersion): VersionSummary {
  return {
    version: version.version,
    createdAt: version.createdAt,
    source: version.source,
    policyVersion: version.policyVersion,
  };
}

export function snapshot(version: StoredVersion): PersonaSnapshot {
  return {
    ...summary(version),
    schemaVersion: version.schemaVersion,
    preferences: version.preferences,
    learning: version.learning,
  };
}

export function verifiedPreferences(policy: Policy, input: unknown): Preferences {
  const decision = policy.preferences(input);
  if (!decision.allowed) throw AppError.badRequest("The selected preferences cannot be saved.");
  return decision.value;
}

export async function current(tx: PersonaTx, expectedVersion?: number) {
  const active = await tx.active();
  if (!active) throw AppError.notFound("Complete onboarding first.");
  if (expectedVersion !== undefined && active.version !== expectedVersion) {
    throw AppError.conflict("The active version changed. Review the latest profile and try again.");
  }
  return active;
}

export async function replay(tx: PersonaTx, commandId: string, fingerprint: string) {
  const past = await tx.command(commandId);
  if (past && past.fingerprint !== fingerprint)
    throw AppError.conflict("This request key was already used for another change.");
  return past;
}

export async function append(
  tx: PersonaTx,
  policy: Policy,
  now: Date,
  input: Omit<StoredVersion, "schemaVersion" | "policyVersion" | "createdAt" | "version">,
) {
  const version: StoredVersion = {
    ...input,
    preferences: verifiedPreferences(policy, input.preferences),
    version: (input.baseVersion ?? 0) + 1,
    schemaVersion: SCHEMA_VERSION,
    policyVersion: policy.version,
    createdAt: now.toISOString(),
  };
  await tx.append(version);
  return snapshot(version);
}
