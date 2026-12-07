import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["integration/*.live.ts"], testTimeout: 30_000 },
});
