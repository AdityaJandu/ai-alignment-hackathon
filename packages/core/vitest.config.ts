import { defineConfig } from "vitest/config";

/** Credential-free domain suites. Live correlation work runs under `test:correlations`. */
export default defineConfig({
  test: {
    include: ["test/*.test.ts"],
  },
});
