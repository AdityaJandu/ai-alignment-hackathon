import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";

const mobileRoot = new URL("../..", import.meta.url).pathname;

describe("mobile routes and module delegation", () => {
  it("keeps sign-in route thin (< 60 lines) and delegates to SignInView", () => {
    const file = readFileSync(join(mobileRoot, "src/app/(auth)/sign-in.tsx"), "utf8");
    const lineCount = file.trim().split("\n").length;
    assert.ok(lineCount < 60, `sign-in.tsx is too fat (${lineCount} lines, expected < 60)`);
    assert.ok(file.includes("SignInView"), "sign-in.tsx must delegate to SignInView");
  });

  it("keeps sign-up route thin (< 60 lines) and delegates to SignUpView", () => {
    const file = readFileSync(join(mobileRoot, "src/app/(auth)/sign-up.tsx"), "utf8");
    const lineCount = file.trim().split("\n").length;
    assert.ok(lineCount < 60, `sign-up.tsx is too fat (${lineCount} lines, expected < 60)`);
    assert.ok(file.includes("SignUpView"), "sign-up.tsx must delegate to SignUpView");
  });

  it("has root home page in app layout", () => {
    assert.ok(
      existsSync(join(mobileRoot, "src/app/(app)/index.tsx")),
      "(app)/index.tsx must exist as landing screen",
    );
  });

  it("leaves no pre-restructure route folders behind", () => {
    assert.equal(existsSync(join(mobileRoot, "src/app/(app)/(tabs)")), false);
    assert.equal(existsSync(join(mobileRoot, "src/app/(app)/settings")), false);
    assert.equal(existsSync(join(mobileRoot, "src/app/(app)/signals")), false);
    assert.equal(existsSync(join(mobileRoot, "src/app/(auth)/onboarding")), false);
  });

  it("guards the auth and authenticated groups with the shared guard table", () => {
    const auth = readFileSync(join(mobileRoot, "src/app/(auth)/_layout.tsx"), "utf8");
    assert.ok(auth.includes("resolveAuthRouteGuard"), "(auth) layout must guard with pathname");

    const app = readFileSync(join(mobileRoot, "src/app/(app)/_layout.tsx"), "utf8");
    assert.ok(app.includes("resolveProtectedRouteGuard"), "(app) layout must guard the stack");
  });

  it("navigates with URL paths instead of route-group segments", () => {
    function collect(dir) {
      return readdirSync(dir).flatMap((entry) => {
        const full = join(dir, entry);
        if (entry === "node_modules") return [];
        if (statSync(full).isDirectory()) return collect(full);
        return /\.(ts|tsx)$/.test(entry) && !entry.includes(".test.") ? [full] : [];
      });
    }

    const offenders = collect(join(mobileRoot, "src/app"))
      .concat(collect(join(mobileRoot, "src/modules")))
      .filter((file) => /["'`]\/\(/.test(readFileSync(file, "utf8")))
      .map((file) => relative(mobileRoot, file));

    assert.deepEqual(offenders, [], `route-group hrefs are unreachable: ${offenders.join(", ")}`);
  });

  it("navigates through the shared route table, never hardcoded path literals", () => {
    function collect(dir) {
      return readdirSync(dir).flatMap((entry) => {
        const full = join(dir, entry);
        if (entry === "node_modules") return [];
        if (statSync(full).isDirectory()) return collect(full);
        return /\.(ts|tsx)$/.test(entry) && !entry.includes(".test.") ? [full] : [];
      });
    }

    const navigationLiteral = /(push\("\/|replace\("\/|href="\/|href=\{`\/)/;

    const offenders = collect(join(mobileRoot, "src/app"))
      .concat(collect(join(mobileRoot, "src/modules")))
      .filter((file) => !relative(mobileRoot, file).startsWith("lib"))
      .filter((file) => navigationLiteral.test(readFileSync(file, "utf8")))
      .map((file) => relative(mobileRoot, file));

    assert.deepEqual(offenders, [], `hrefs must come from ROUTES: ${offenders.join(", ")}`);
  });
});
