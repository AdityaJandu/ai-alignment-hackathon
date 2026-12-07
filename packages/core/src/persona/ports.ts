import type {
  Capability,
  PersonaSnapshot,
  PreferenceChange,
  PreferencePatch,
} from "@persona-os/shared";

export type Actor =
  | { kind: "browser"; userId: string }
  | { kind: "connection"; userId: string; connectionId: string; scopes: readonly Capability[] }
  | { kind: "evaluation"; userId: string };

export type StoredVersion = PersonaSnapshot & {
  commandId: string;
  fingerprint: string;
  baseVersion: number | null;
};

export type StoredProposal = {
  id: string;
  channel: "browser" | "connection";
  connectionId: string | null;
  baseVersion: number;
  patch: PreferencePatch;
  changes: readonly PreferenceChange[];
  fingerprint: string;
  policyVersion: string;
  status: "needs_review" | "approved" | "rejected";
  createdAt: string;
  expiresAt: string;
  appliedVersion: number | null;
};

export interface PersonaTx {
  active(): Promise<StoredVersion | null>;
  history(): Promise<StoredVersion[]>;
  version(version: number): Promise<StoredVersion | null>;
  command(commandId: string): Promise<StoredVersion | null>;
  create(createdAt: string): Promise<void>;
  append(version: StoredVersion): Promise<void>;
  proposals(): Promise<StoredProposal[]>;
  proposal(id: string): Promise<StoredProposal | null>;
  addProposal(proposal: StoredProposal): Promise<void>;
  settle(proposal: StoredProposal): Promise<void>;
  erase(): Promise<void>;
}

export interface PersonaStore {
  read<T>(userId: string, work: (tx: PersonaTx) => Promise<T>): Promise<T>;
  write<T>(userId: string, work: (tx: PersonaTx) => Promise<T>): Promise<T>;
}
