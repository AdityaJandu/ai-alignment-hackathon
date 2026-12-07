// @vitest-environment node

import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

const require = createRequire(import.meta.url);
const nextConfig = require.resolve("next/dist/server/config");
const nextConstants = require.resolve("next/constants");

it.each([
  { workspace: true, local: false, deployed: false, expected: "workspace-db" },
  { workspace: true, local: true, deployed: false, expected: "local-db" },
  { workspace: true, local: true, deployed: true, expected: "deployed-db" },
  { workspace: false, local: false, deployed: false, expected: "" },
])("resolves the database URL from $expected", ({ workspace, local, deployed, expected }) => {
  const root = mkdtempSync(join(tmpdir(), "persona-next-env-"));
  try {
    const app = join(root, "apps", "web");
    mkdirSync(app, { recursive: true });
    copyFileSync(new URL("../next.config.ts", import.meta.url), join(app, "next.config.ts"));
    symlinkSync(
      new URL("../node_modules/", import.meta.url),
      join(app, "node_modules"),
      "junction",
    );
    if (workspace) writeFileSync(join(root, ".env"), "DATABASE_URL=workspace-db\n");
    if (local) writeFileSync(join(app, ".env.local"), "DATABASE_URL=local-db\n");

    const databaseUrl = execFileSync(
      process.execPath,
      [
        "-e",
        `const { PHASE_DEVELOPMENT_SERVER } = require(process.argv[2]);
         require(process.argv[1]).default(PHASE_DEVELOPMENT_SERVER, process.argv[3])
           .then(() => process.stdout.write(process.env.DATABASE_URL ?? ""))
           .catch((error) => { console.error(error); process.exitCode = 1; });`,
        nextConfig,
        nextConstants,
        app,
      ],
      {
        cwd: root,
        encoding: "utf8",
        env: { NODE_ENV: "development", ...(deployed ? { DATABASE_URL: "deployed-db" } : {}) },
      },
    );
    expect(databaseUrl).toBe(expected);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
