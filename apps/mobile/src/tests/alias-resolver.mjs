import { existsSync, statSync } from "node:fs";
import { resolve as pathResolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const srcRoot = fileURLToPath(new URL("../", import.meta.url));

const CANDIDATE_SUFFIXES = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

const RELATIVE_PREFIXES = ["./", "../"];

/**
 * Resolves the `@/*` -> `src/*` alias for the `node --test` runner, which has no tsconfig
 * paths support. Metro and tsc resolve the same alias from apps/mobile/tsconfig.json.
 *
 * Extensionless relative imports inside workspace packages (a `packages` folder source
 * file) get a `.ts` retry: ESM demands explicit extensions, while the bundlers and tsc
 * that build the apps accept both. Falls back to the original error when nothing matches.
 */
export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const base = pathResolve(srcRoot, specifier.slice(2));
    for (const suffix of CANDIDATE_SUFFIXES) {
      const candidate = base + suffix;
      if (existsSync(candidate) && statSync(candidate).isFile()) {
        return { url: pathToFileURL(candidate).href, shortCircuit: true };
      }
    }

    throw new Error(`apps/mobile "@/" alias could not resolve ${specifier}`);
  }

  if (RELATIVE_PREFIXES.some((prefix) => specifier.startsWith(prefix))) {
    try {
      return await nextResolve(specifier, context);
    } catch (error) {
      if (error?.code !== "ERR_MODULE_NOT_FOUND") throw error;
      for (const suffix of CANDIDATE_SUFFIXES.slice(1)) {
        try {
          return await nextResolve(specifier + suffix, context);
        } catch {
          // Try the next candidate; the original error is rethrown below.
        }
      }
      throw error;
    }
  }

  return nextResolve(specifier, context);
}
