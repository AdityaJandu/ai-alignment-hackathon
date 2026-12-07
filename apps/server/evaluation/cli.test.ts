import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, it } from "vitest";

const execute = promisify(execFile);
const cli = fileURLToPath(new URL("./cli.ts", import.meta.url));
const nodeArgs = ["--import", import.meta.resolve("tsx"), cli];

it("prints a digest-only fixture manifest without saving output by default", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "persona-eval-cli-"));
  try {
    const { stdout } = await execute(process.execPath, nodeArgs, { cwd });
    expect(JSON.parse(stdout)).toMatchObject({
      synthetic: true,
      model: { kind: "fixture" },
      counts: { succeeded: 6 },
    });
    expect(stdout).not.toContain("Synthetic fixture response.");
    expect(await readdir(cwd)).toEqual([]);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

it("writes a private review file only to its explicit path and refuses overwrite", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "persona-eval-cli-"));
  try {
    const args = [...nodeArgs, "--out", "manifest.json", "--review-out", "blind.json"];
    await execute(process.execPath, args, { cwd });
    const manifest = await readFile(join(cwd, "manifest.json"), "utf8");
    const raw = await readFile(join(cwd, "blind.json"), "utf8");
    expect(manifest).not.toContain("Synthetic fixture response.");
    expect(raw).toContain("Synthetic fixture response.");
    expect((await stat(join(cwd, "blind.json"))).mode & 0o777).toBe(0o600);
    await expect(execute(process.execPath, args, { cwd })).rejects.toMatchObject({ code: 1 });
    expect(await readFile(join(cwd, "blind.json"), "utf8")).toBe(raw);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

it("requires explicit local opt-in and complete pinned model metadata", async () => {
  await expect(execute(process.execPath, [...nodeArgs, "--port", "9231"])).rejects.toMatchObject({
    code: 1,
    stderr: expect.stringContaining("--live-local"),
  });
  await expect(execute(process.execPath, [...nodeArgs, "--live-local"])).rejects.toMatchObject({
    code: 1,
    stderr: expect.stringContaining("--model-sha256"),
  });
});
