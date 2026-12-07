import { expect, it } from "vitest";
import { memoryApprovalSchema, memoryProposalSchema } from "../src/memory";

const id = "30000000-0000-4000-8000-000000000001";

it("requires explicit consent and rejects client-provided provenance and owner", () => {
  const note = { id, kind: "profile", text: "Work starts on Monday." };

  expect(memoryProposalSchema.safeParse(note).success).toBe(false);
  expect(memoryProposalSchema.safeParse({ ...note, consent: false }).success).toBe(false);
  expect(memoryProposalSchema.safeParse({ ...note, consent: true, source: "user" }).success).toBe(
    false,
  );
  expect(memoryProposalSchema.safeParse({ ...note, consent: true, userId: "alice" }).success).toBe(
    false,
  );
  expect(memoryProposalSchema.safeParse({ ...note, consent: true }).success).toBe(true);
  expect(memoryApprovalSchema.safeParse({ id }).success).toBe(false);
  expect(memoryApprovalSchema.safeParse({ id, consent: true }).success).toBe(true);
});

it("bounds intake text and accepts only a UTC expiry and known task category", () => {
  const note = { id, kind: "semantic", text: "Search uses PostgreSQL.", consent: true };

  expect(memoryProposalSchema.safeParse({ ...note, text: "x".repeat(801) }).success).toBe(false);
  expect(memoryProposalSchema.safeParse({ ...note, expiresAt: "2026-02-01" }).success).toBe(false);
  expect(memoryProposalSchema.safeParse({ ...note, task: "arbitrary" }).success).toBe(false);
  expect(
    memoryProposalSchema.safeParse({ ...note, expiresAt: "2026-02-01T00:00:00Z", task: "coding" })
      .success,
  ).toBe(true);
});
