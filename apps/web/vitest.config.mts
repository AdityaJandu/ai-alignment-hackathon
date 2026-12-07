import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * Vitest setup for the web app's component and feature tests.
 *
 * jsdom provides the DOM for React Testing Library; the `@` alias resolves to `src/*`
 * exactly as Next.js does, so tests import modules the same way the application does.
 */
export default defineConfig({
  esbuild: {
    jsx: "automatic",
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    include: ["test/**/*.test.{ts,tsx}", "src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/tests/setup.ts"],
  },
});
