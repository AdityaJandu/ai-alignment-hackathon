import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = join(dirname(import.meta.dirname), "..", "..");
const WEB_APP = join(REPO_ROOT, "apps/web/src/app");
const WEB_SRC = join(REPO_ROOT, "apps/web/src");

const HARDCODED_NAVIGATION = /(push\("\/|replace\("\/|href="\/|href=\{`\/)/;

function collectSourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (entry === "node_modules") return [];
    if (statSync(full).isDirectory()) return collectSourceFiles(full);
    return /\.(ts|tsx)$/.test(entry) && !entry.includes(".test.") ? [full] : [];
  });
}

describe("web route architecture", () => {
  it("has root home page and auth pages", () => {
    expect(existsSync(join(WEB_APP, "page.tsx"))).toBe(true);
    expect(existsSync(join(WEB_APP, "(auth)/sign-in/page.tsx"))).toBe(true);
    expect(existsSync(join(WEB_APP, "(auth)/sign-up/page.tsx"))).toBe(true);
  });

  it("leaves no pre-restructure route folders behind", () => {
    expect(existsSync(join(WEB_APP, "(tabs)"))).toBe(false);
    expect(existsSync(join(WEB_APP, "(auth)/onboarding"))).toBe(false);
    expect(existsSync(join(WEB_APP, "settings"))).toBe(false);
  });

  it("navigates through the shared route table, never hardcoded path literals", () => {
    const offenders = collectSourceFiles(WEB_SRC)
      .filter((file) => !file.startsWith(join(WEB_SRC, "lib")))
      .filter((file) => HARDCODED_NAVIGATION.test(readFileSync(file, "utf8")))
      .map((file) => relative(REPO_ROOT, file));

    expect(offenders).toEqual([]);
  });
});
