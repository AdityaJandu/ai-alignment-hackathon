import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { getNativeTabsTintColor } from "./theme.ts";

const mobileRoot = new URL("../..", import.meta.url).pathname;
const globalCssPath = join(mobileRoot, "global.css");
const tailwindConfigPath = join(mobileRoot, "tailwind.config.js");

const REQUIRED_TOKENS = [
  "background",
  "foreground",
  "card",
  "card-foreground",
  "popover",
  "popover-foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "destructive",
  "destructive-foreground",
  "border",
  "input",
  "ring",
  "success",
  "warning",
  "info",
  "priority-p0",
  "priority-p1",
  "priority-p2",
  "priority-p3",
  "priority-p4",
];

describe("mobile theme and priority contract", () => {
  const globalCss = readFileSync(globalCssPath, "utf8");
  const tailwindConfig = readFileSync(tailwindConfigPath, "utf8");

  it("defines every required semantic variable in light mode (:root)", () => {
    const rootBlockMatch = /:root\s*\{([^}]+)\}/.exec(globalCss);
    assert.ok(rootBlockMatch, "Missing :root block in global.css");
    const rootBlock = rootBlockMatch[1];

    for (const token of REQUIRED_TOKENS) {
      assert.ok(rootBlock.includes(`--${token}:`), `Missing light token --${token} in global.css`);
    }
  });

  it("defines every required semantic variable in dark mode (.dark:root)", () => {
    const darkBlockMatch = /\.dark:root\s*\{([^}]+)\}/.exec(globalCss);
    assert.ok(darkBlockMatch, "Missing .dark:root block in global.css");
    const darkBlock = darkBlockMatch[1];

    for (const token of REQUIRED_TOKENS) {
      assert.ok(darkBlock.includes(`--${token}:`), `Missing dark token --${token} in global.css`);
    }
  });

  it("maps priority tokens into tailwind.config.js", () => {
    for (const tier of ["p0", "p1", "p2", "p3", "p4"]) {
      assert.ok(
        tailwindConfig.includes(`"priority-${tier}": "hsl(var(--priority-${tier}))"`),
        `Missing priority-${tier} mapping in tailwind.config.js`,
      );
    }
  });

  it("pins getNativeTabsTintColor to --primary from global.css", () => {
    const lightPrimary = /:root\s*\{[^}]*--primary:\s*([0-9\s%]+);/.exec(globalCss)?.[1]?.trim();
    const darkPrimary = /\.dark:root\s*\{[^}]*--primary:\s*([0-9\s%]+);/
      .exec(globalCss)?.[1]
      ?.trim();

    assert.ok(lightPrimary, "Missing light primary in global.css");
    assert.ok(darkPrimary, "Missing dark primary in global.css");

    assert.equal(getNativeTabsTintColor("light"), `hsl(${lightPrimary})`);
    assert.equal(getNativeTabsTintColor("dark"), `hsl(${darkPrimary})`);
    assert.equal(getNativeTabsTintColor(null), `hsl(${lightPrimary})`);
  });

  it("contains zero unapproved hardcoded hex colors in app and module files", () => {
    function findSourceFiles(dir) {
      return readdirSync(dir).flatMap((entry) => {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) return findSourceFiles(full);
        if (/\.(tsx|ts|jsx|js)$/.test(entry) && !entry.includes(".test.")) return [full];
        return [];
      });
    }

    const sourceFiles = [
      ...findSourceFiles(join(mobileRoot, "src/app")),
      ...findSourceFiles(join(mobileRoot, "src/modules")),
    ];

    const hexPattern = /#(?:[0-9a-fA-F]{3}){1,2}\b/g;
    const violations = [];

    for (const file of sourceFiles) {
      const content = readFileSync(file, "utf8");
      const matches = content.match(hexPattern);
      if (matches) {
        violations.push({ file: file.replace(mobileRoot, ""), matches });
      }
    }

    assert.deepEqual(violations, [], `Found hardcoded hex colors: ${JSON.stringify(violations)}`);
  });
});
