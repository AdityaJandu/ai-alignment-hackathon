import { defineConfig } from "vitest/config";

/**
 * `pnpm test` runs the deterministic specs in `test/`. The measurements in `bench/` time the codec
 * and count Redis round trips, and are run on purpose with `pnpm bench` so suite-wide CPU contention
 * cannot turn a measurement into a false failure.
 */
export default defineConfig({
  test: { include: ["test/**/*.test.ts"] },
});
