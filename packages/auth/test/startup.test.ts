import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@persona-os/db", () => ({
  db: {},
  schemas: {},
}));

// Partial: the real cacheSpecFor is needed to build the session family spec.
vi.mock("@persona-os/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@persona-os/platform")>()),
  isRedisConfigured: false,
  getCachedData: vi.fn(),
  setCachedData: vi.fn(),
  invalidateCacheGroup: vi.fn(),
}));

describe("Production startup environment validation", { timeout: 15000 }, () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("throws startup error in production when BETTER_AUTH_SECRET is missing", async () => {
    process.env.NODE_ENV = "production";
    delete process.env.BETTER_AUTH_SECRET;
    process.env.BETTER_AUTH_URL = "https://api.example.test";

    await expect(import("../src/index")).rejects.toThrow(
      "[auth] Missing required environment variable: BETTER_AUTH_SECRET must be set in production.",
    );
  });

  it("throws startup error in production when BETTER_AUTH_URL is missing outside Next runtime", async () => {
    process.env.NODE_ENV = "production";
    process.env.BETTER_AUTH_SECRET = "production-secret-min-32-characters";
    delete process.env.NEXT_RUNTIME;
    delete process.env.BETTER_AUTH_URL;

    await expect(import("../src/index")).rejects.toThrow(
      "[auth] Missing required environment variable: BETTER_AUTH_URL must be set in production.",
    );
  });

  it("throws startup error in production when NEXT_PUBLIC_APP_URL is missing under Next runtime", async () => {
    process.env.NODE_ENV = "production";
    process.env.BETTER_AUTH_SECRET = "production-secret-min-32-characters";
    process.env.NEXT_RUNTIME = "nodejs";
    delete process.env.NEXT_PUBLIC_APP_URL;

    await expect(import("../src/index")).rejects.toThrow(
      "[auth] Missing required environment variable: NEXT_PUBLIC_APP_URL must be set in production.",
    );
  });
});

it("fails production startup when the session signing secret is too short", async () => {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("BETTER_AUTH_SECRET", "too-short");
  vi.stubEnv("BETTER_AUTH_URL", "https://api.example.test");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
  try {
    await expect(import("../src/index")).rejects.toThrow("32 characters");
  } finally {
    vi.unstubAllEnvs();
  }
});
