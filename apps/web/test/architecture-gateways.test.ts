import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(import.meta.dirname, "../src");

/** External packages that must be reached only through a gateway module. */
const WRAPPED = new Set([
  "@persona-os/api-client",
  "@persona-os/api-client/server",
  "@persona-os/auth",
  "@persona-os/auth/client",
  "@persona-os/shared",
  "@tanstack/react-query",
  "react-error-boundary",
]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (entry === "node_modules") return [];
    if (statSync(full).isDirectory()) return collectSourceFiles(full);
    return /\.tsx?$/.test(entry) && !entry.includes(".test.") ? [full] : [];
  });
}

function collectSourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (entry === "node_modules") return [];
    if (statSync(full).isDirectory()) return collectSourceFiles(full);
    return /\.tsx?$/.test(entry) && !entry.includes(".test.") ? [full] : [];
  });
}

function wrappedSpecifiers(file: string): string[] {
  const source = readFileSync(file, "utf8");
  return [...source.matchAll(/from\s+"([^"]+)"/g)]
    .flatMap((match) => (match[1] ? [match[1]] : []))
    .filter((specifier) => WRAPPED.has(specifier));
}

function relativePath(file: string): string {
  return path.relative(SRC, file).split(path.sep).join("/");
}

const isGateway = (file: string): boolean => {
  const rel = relativePath(file);
  return rel.startsWith("lib/") || rel.startsWith("components/ui/");
};

describe("apps/web external package gateway rule", () => {
  const files = sourceFiles(SRC);

  it("keeps every non-gateway file off the wrapped packages", () => {
    const offenders = files
      .filter((file) => !isGateway(file))
      .flatMap((file) =>
        wrappedSpecifiers(file).map((specifier) => `${relativePath(file)} -> ${specifier}`),
      );

    expect(offenders).toEqual([]);
  });

  it("reads real wrapped imports, not an empty scan", () => {
    const gatewayUsage = files
      .filter(isGateway)
      .flatMap((file) => wrappedSpecifiers(file))
      .sort();

    expect(gatewayUsage).toContain("@persona-os/api-client");
    expect(gatewayUsage).toContain("@persona-os/auth");
    expect(new Set(gatewayUsage).size).toBeGreaterThan(2);
  });
});
