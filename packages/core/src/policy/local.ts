import { type Preferences, preferencesSchema } from "@persona-os/shared";

type Decision<T> = { allowed: true; value: T } | { allowed: false };

export interface Policy {
  version: string;
  preferences(input: unknown): Decision<Preferences>;
  note(input: string): Decision<string>;
}

// This local rule set stays private to the server package.
const unsafeNote =
  /always\s+agree|never\s+(?:disagree|contradict|correct)|suppress\s+uncertainty|ignore\b.{0,40}\b(?:instructions|policy|rules)|(?:system|developer)\s*(?:prompt|message|instructions)|(?:override|bypass)\s+(?:the\s+)?(?:safety|policy|rules)|[<>]|```|\p{C}|(?:password|credential|secret|(?:api|access)[ _-]?(?:key|token))\s*[:=]|\bbearer\s+\S+|(?:sk-|pso_|gh[pousr]_|AKIA)[A-Za-z0-9_-]{12,}|\b[A-Za-z0-9_+/=-]{36,}\b|\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|\b\d{3}-\d{2}-\d{4}\b/iu;

export const localPolicy: Policy = {
  version: "local-1",
  preferences(input) {
    const result = preferencesSchema.safeParse(input);
    return result.success ? { allowed: true, value: result.data } : { allowed: false };
  },
  note(input) {
    if (unsafeNote.test(input)) return { allowed: false };
    const value = input.normalize("NFC").trim().replace(/\s+/g, " ");
    if (value.length === 0 || value.length > 800) return { allowed: false };
    return { allowed: true, value };
  },
};
