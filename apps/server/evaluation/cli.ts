import { execFileSync } from "node:child_process";
import { lstat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { FIXTURE_AT } from "./fixtures/corpus";
import { fixtureProvider, localProvider } from "./provider";
import { runEvaluation } from "./runner";

function codeRevision() {
  const cwd = new URL(".", import.meta.url);
  return {
    commit: execFileSync("git", ["rev-parse", "HEAD"], { cwd, encoding: "utf8" }).trim(),
    dirty: Boolean(
      execFileSync("git", ["status", "--porcelain"], { cwd, encoding: "utf8" }).trim(),
    ),
  };
}

function numeric(input: string | undefined, fallback: number) {
  if (input === undefined) return fallback;
  return /^\d+$/u.test(input) ? Number(input) : Number.NaN;
}

async function ensureNewPath(path: string | undefined) {
  if (path === undefined) return;
  if (path.length === 0) throw new Error("Artifact paths must be nonempty.");
  try {
    await lstat(path);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return;
    throw error;
  }
  throw new Error("Evaluation artifact already exists.");
}

async function main() {
  const { values } = parseArgs({
    options: {
      suite: { type: "string", default: "smoke" },
      repetitions: { type: "string" },
      seed: { type: "string" },
      feedback: { type: "boolean" },
      "timeout-ms": { type: "string" },
      "live-local": { type: "boolean" },
      model: { type: "string" },
      "model-sha256": { type: "string" },
      runtime: { type: "string" },
      port: { type: "string" },
      out: { type: "string" },
      "review-out": { type: "string" },
    },
  });
  const { suite, feedback = false, out, "review-out": reviewOut, "live-local": live } = values;
  if (suite !== "smoke" && suite !== "full")
    throw new Error("Choose --suite smoke or --suite full.");
  if (
    !live &&
    [values.model, values["model-sha256"], values.runtime, values.port].some(
      (value) => value !== undefined,
    )
  ) {
    throw new Error("Model options require --live-local.");
  }
  if (out && reviewOut && resolve(out) === resolve(reviewOut))
    throw new Error("Use distinct artifact paths.");
  await ensureNewPath(out);
  await ensureNewPath(reviewOut);

  const provider = live
    ? localProvider({
        id: values.model ?? "",
        revision: values["model-sha256"] ?? "",
        runtime: values.runtime ?? "",
        port: numeric(values.port, 8080),
      })
    : fixtureProvider;
  const controller = new AbortController();
  const onInterrupt = () => controller.abort();
  process.on("SIGINT", onInterrupt);
  try {
    const { manifest, review } = await runEvaluation({
      provider,
      suite,
      feedback,
      collectReview: reviewOut !== undefined,
      repetitions: numeric(values.repetitions, suite === "smoke" ? 1 : 2),
      seed: numeric(values.seed, 2026),
      timeoutMs: numeric(values["timeout-ms"], 60_000),
      code: codeRevision(),
      signal: controller.signal,
      ...(live ? {} : { clock: () => new Date(FIXTURE_AT), measure: () => 0 }),
    });
    const json = `${JSON.stringify(manifest, null, 2)}\n`;
    if (out) await writeFile(out, json, { flag: "wx", mode: 0o600 });
    else process.stdout.write(json);
    if (reviewOut && review) {
      await writeFile(reviewOut, `${JSON.stringify(review, null, 2)}\n`, {
        flag: "wx",
        mode: 0o600,
      });
    }
    if (manifest.status === "cancelled") process.exitCode = 130;
    else if (manifest.counts.failed > 0) process.exitCode = 1;
  } finally {
    process.off("SIGINT", onInterrupt);
  }
}

await main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Evaluation failed."}\n`);
  process.exitCode = 1;
});
