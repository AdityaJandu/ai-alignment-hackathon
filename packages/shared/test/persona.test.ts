import { expect, it } from "vitest";
import * as shared from "../src/index";

it("normalizes skipped questionnaire groups and rejects privileged or unknown preferences", () => {
  expect(shared).toHaveProperty("preferencesSchema");
  expect(shared.preferencesSchema.parse({})).toEqual({ global: {}, coding: {} });
  expect(
    shared.preferencesSchema.safeParse({ global: { disagreement: "always-agree" } }).success,
  ).toBe(false);
  expect(
    shared.preferencesSchema.safeParse({ coding: { instructions: "custom prompt" } }).success,
  ).toBe(false);
});

it("accepts a typed leaf removal and rejects empty or unbounded patches", () => {
  expect(shared).toHaveProperty("patchSchema");
  expect(shared.patchSchema.parse({ global: { tone: null } })).toEqual({ global: { tone: null } });
  expect(shared.patchSchema.safeParse({ global: {} }).success).toBe(false);
  expect(shared.patchSchema.safeParse({ coding: { language: "x".repeat(51) } }).success).toBe(
    false,
  );
});
