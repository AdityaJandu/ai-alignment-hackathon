import type { MemoryConfidence, MemoryKind, ProjectScope, Task } from "@persona-os/shared";

export type StoredMemory = {
  id: string;
  projectId: string | null;
  text: string;
  kind: MemoryKind;
  source: "user";
  task: Task | null;
  confidence: MemoryConfidence;
  sensitivity: "standard" | "restricted";
  createdAt: Date;
  approvedAt: Date | null;
  expiresAt: Date | null;
  supersededBy: string | null;
  policyVersion: string;
};

export type MemoryCandidate = Pick<
  StoredMemory,
  "id" | "text" | "task" | "confidence" | "createdAt"
>;
export type CandidateScope = { projectId: string | null; task: Task; asOf: Date };

export interface MemoryTx {
  hasProfile(): Promise<boolean>;
  projects(): Promise<ProjectScope[]>;
  project(id: string): Promise<ProjectScope | null>;
  insertProject(project: ProjectScope): Promise<void>;
  deleteProject(id: string): Promise<boolean>;
  list(): Promise<StoredMemory[]>;
  find(id: string): Promise<StoredMemory | null>;
  insert(record: StoredMemory): Promise<void>;
  approve(id: string, changes: Pick<StoredMemory, "approvedAt" | "policyVersion">): Promise<void>;
  supersede(id: string, replacementId: string): Promise<void>;
  delete(id: string): Promise<boolean>;
  candidates(scope: CandidateScope): Promise<MemoryCandidate[]>;
}

export interface MemoryStore {
  read<T>(userId: string, work: (tx: MemoryTx) => Promise<T>): Promise<T>;
  write<T>(userId: string, work: (tx: MemoryTx) => Promise<T>): Promise<T>;
}
