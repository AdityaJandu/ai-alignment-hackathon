import { defineConfig } from "vitest/config";

/** Live PostgreSQL suites for correlation state: real data, real RLS, never vacuous. */
export default defineConfig({
  test: {
    include: ["test/live/**/*.test.ts"],
    hookTimeout: 180_000,
    testTimeout: 60_000,
  },
});
