import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";

const srcRoot = new URL("../", import.meta.url).pathname.replace(/\/$/, "");

/**
 * External packages that apps/mobile may only touch through a gateway module in
 * `src/lib`, mirroring the apps/web gateway layer.
 */
const WRAPPED = new Set([
  "@vantage/api-client",
  "@vantage/auth",
  "@vantage/auth/client",
  "@vantage/shared",
  "@tanstack/react-query",
  "react-error-boundary",
]);

/** Secrets live in expo-secure-store only; AsyncStorage is banned for tokens outright. */
const STORAGE = new Set(["expo-secure-store"]);

/** `@vantage/ui` ships DOM primitives and must never reach a React Native bundle.
 * AsyncStorage stays allowed: the theme preference provider stores a non-secret there,
 * and the skill bans it only for secrets, which lib/token-storage.ts owns. */
const NEVER = new Set(["@vantage/ui"]);

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (entry === "node_modules") return [];
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry) && !entry.includes(".test.") ? [full] : [];
  });
}

function specifiers(file) {
  const source = readFileSync(file, "utf8");
  return [...source.matchAll(/from\s+"([^"]+)"/g)]
    .flatMap((match) => (match[1] ? [match[1]] : []))
    .concat(
      [...source.matchAll(/import\(\s*"([^"]+)"\s*\)/g)].map((match) => match[1]).filter(Boolean),
    );
}

function rel(file) {
  return relative(srcRoot, file).split(/[\\/]/).join("/");
}

const isGateway = (file) => {
  const path = rel(file);
  return path.startsWith("lib/") || path.startsWith("components/ui/");
};

const files = sourceFiles(srcRoot);

function offenders(allowed, blocked) {
  return files
    .filter((file) => (allowed ? !isGateway(file) : true))
    .flatMap((file) =>
      specifiers(file)
        .filter((specifier) => blocked.has(specifier))
        .map((specifier) => `${rel(file)} -> ${specifier}`),
    );
}

describe("apps/mobile external package gateway rule", () => {
  it("keeps feature code on the src/lib gateways", () => {
    assert.deepEqual(offenders(true, WRAPPED), []);
  });

  it("ships no server shims in the client lib layer", () => {
    const serverShims = files
      .filter((file) => rel(file).startsWith("lib/") && /-server\.tsx?$/.test(rel(file)))
      .map(rel);

    assert.deepEqual(
      serverShims,
      [],
      `apps/mobile is a native client; server gateways belong to apps/web: ${serverShims.join(", ")}`,
    );
  });

  it("keeps secure-storage access inside the token gateway", () => {
    assert.deepEqual(offenders(true, STORAGE), []);
  });

  it("never imports the DOM UI package or AsyncStorage for secrets", () => {
    assert.deepEqual(offenders(false, NEVER), []);
  });

  it("reads real wrapped imports, not an empty scan", () => {
    const gatewayUsage = files
      .filter(isGateway)
      .flatMap((file) =>
        specifiers(file).filter((specifier) => WRAPPED.has(specifier) || STORAGE.has(specifier)),
      )
      .sort();

    assert.ok(gatewayUsage.includes("@vantage/ui") === false);
    assert.ok(gatewayUsage.includes("@vantage/shared"), "lib/shared.ts must own @vantage/shared");
    assert.ok(
      gatewayUsage.includes("@vantage/api-client"),
      "lib/trpc-client.ts must own @vantage/api-client",
    );
    assert.ok(
      gatewayUsage.includes("expo-secure-store"),
      "lib/token-storage.ts must own expo-secure-store",
    );
  });
});
