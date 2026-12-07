import * as schemas from "@persona-os/db/schema";
import { getSchema } from "better-auth/db";
import { bearer } from "better-auth/plugins";
import { expect, it } from "vitest";

it("maps every table and field expected by the installed Better Auth configuration", () => {
  const expected = getSchema({ emailAndPassword: { enabled: true }, plugins: [bearer()] });
  const mapped = Object.entries(schemas);
  for (const [table, definition] of Object.entries(expected)) {
    const mapping = mapped.find(([key]) => key === table)?.[1];
    expect(mapping, table).toBeDefined();
    for (const field of Object.keys(definition.fields)) {
      expect(mapping, `${table}.${field}`).toHaveProperty(field);
    }
  }
});
