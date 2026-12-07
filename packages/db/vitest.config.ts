import { defineConfig } from "vitest/config";

/** Credential-free unit and static-assertion suites. Live isolation runs under `test:rls`. */
export default defineConfig({
  test: {
    include: ["test/*.test.ts"],
  },
});
