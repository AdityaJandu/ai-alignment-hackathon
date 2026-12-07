import type { RouterInputs, RouterOutputs } from "@/lib/trpc-client";

export type PersonaSnapshot = NonNullable<RouterOutputs["persona"]["active"]>;
export type Preferences = PersonaSnapshot["preferences"];
export type PreferenceChange = RouterOutputs["persona"]["diff"][number];
type PreferencePatch = NonNullable<RouterInputs["persona"]["update"]["patch"]>;

export type PreferenceField<Group extends keyof Preferences> = {
  [Key in keyof Preferences[Group]]-?: {
    key: Key;
    label: string;
    options: readonly (string & NonNullable<Preferences[Group][Key]>)[];
  };
}[keyof Preferences[Group]];

export const globalFields = [
  { key: "detail", label: "Response detail", options: ["concise", "balanced", "detailed"] },
  { key: "tone", label: "Tone", options: ["direct", "neutral", "warm"] },
  { key: "disagreement", label: "Disagreement", options: ["tactful", "direct", "evidence-first"] },
  { key: "clarify", label: "Clarifying questions", options: ["when-blocked", "early"] },
  { key: "format", label: "Response format", options: ["bullets", "prose"] },
] as const satisfies readonly PreferenceField<"global">[];

export const codingFields = [
  { key: "testing", label: "Testing", options: ["targeted", "test-first"] },
  { key: "workflow", label: "Workflow", options: ["minimal", "stepwise"] },
  {
    key: "language",
    label: "Language",
    options: ["TypeScript", "JavaScript", "Python", "Rust", "Go", "Java", "SQL"],
  },
] as const satisfies readonly PreferenceField<"coding">[];

export const emptyPreferences: Preferences = { global: {}, coding: {} };

const fieldLabels = new Map<string, string>([
  ...globalFields.map(({ key, label }) => [`global.${key}`, label] as const),
  ...codingFields.map(({ key, label }) => [`coding.${key}`, label] as const),
  ["learning", "Learning proposals"],
]);

export function preferenceLabel(field: string) {
  return fieldLabels.get(field) ?? field;
}

export function preferenceValue(value: string | null) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1).replaceAll("-", " ") : "Not set";
}

export function preferenceChanges(before: Preferences, after: Preferences): PreferenceChange[] {
  return [
    ...globalFields.flatMap(({ key }) => {
      const from = before.global[key] ?? null;
      const to = after.global[key] ?? null;
      return from === to ? [] : [{ field: `global.${key}`, from, to }];
    }),
    ...codingFields.flatMap(({ key }) => {
      const from = before.coding[key] ?? null;
      const to = after.coding[key] ?? null;
      return from === to ? [] : [{ field: `coding.${key}`, from, to }];
    }),
  ];
}

export function preferencePatch(changes: PreferenceChange[]): PreferencePatch | undefined {
  if (changes.length === 0) return undefined;
  const groupEntries = (group: keyof Preferences) =>
    changes
      .filter(({ field }) => field.startsWith(`${group}.`))
      .map(({ field, to }) => [field.slice(group.length + 1), to] as const);

  const global = groupEntries("global");
  const coding = groupEntries("coding");
  return {
    ...(global.length > 0 && { global: Object.fromEntries(global) }),
    ...(coding.length > 0 && { coding: Object.fromEntries(coding) }),
  };
}
