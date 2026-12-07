import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

it("keeps package and transport implementations out of the core use cases", () => {
  const core = new URL("../../../packages/core/src/", import.meta.url).pathname;
  const violations = readdirSync(core, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".ts"))
    .flatMap((file) => {
      const source = readFileSync(join(core, file), "utf8");
      return [
        ...source.matchAll(
          /(?:from\s+|import\s*\()?["'](@persona-os\/(?:db|api|auth)(?:[^"']*)|drizzle-orm[^"']*|fastify|@trpc\/[^"']*)["']/g,
        ),
      ].map((match) => `${file}: ${match[1]}`);
    });
  expect(violations).toEqual([]);
});
