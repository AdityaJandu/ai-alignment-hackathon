import { defineConfig } from "vitest/config";

/** Live PostgreSQL suites: these need real credentials and must never pass vacuously. */
export default defineConfig({
  test: {
    include: ["test/live/**/*.test.ts"],
    hookTimeout: 180_000,
    testTimeout: 60_000,
  },
});
