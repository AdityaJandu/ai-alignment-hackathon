import { describe, expect, it, vi } from "vitest";
import type { AuthSubmitDeps } from "@/modules/auth/lib/auth-submit";
import { runSignIn, runSignUp } from "@/modules/auth/lib/auth-submit";

function deps(overrides: Partial<AuthSubmitDeps> = {}) {
  const queryClient = {
    cancelQueries: vi.fn().mockResolvedValue(undefined),
    clear: vi.fn(),
  };

  return {
    queryClient,
    submit: vi.fn().mockResolvedValue({ data: {}, error: null }),
    getSession: vi.fn().mockResolvedValue({ user: { id: "usr_1" } }),
    ...overrides,
  };
}

describe("runSignIn", () => {
  it("routes an authenticated user to home and purges stale caches", async () => {
    const d = deps();

    const outcome = await runSignIn({ email: " user@example.com ", password: " password123 " }, d);

    expect(outcome).toEqual({ ok: true, route: "/" });
    expect(d.submit).toHaveBeenCalledWith({ email: "user@example.com", password: " password123 " });
    expect(d.queryClient.cancelQueries).toHaveBeenCalled();
    expect(d.queryClient.clear).toHaveBeenCalled();
  });

  it("surfaces the server message and keeps the caches untouched on rejection", async () => {
    const d = deps({
      submit: vi.fn().mockResolvedValue({ data: null, error: { message: "Invalid credentials" } }),
    });

    expect(await runSignIn({ email: "a@b.co", password: "x" }, d)).toEqual({
      ok: false,
      error: "Invalid credentials",
    });
    expect(d.queryClient.clear).not.toHaveBeenCalled();
    expect(d.getSession).not.toHaveBeenCalled();
  });

  it("reports a thrown network failure instead of routing", async () => {
    const d = deps({ submit: vi.fn().mockRejectedValue(new Error("Failed to fetch")) });

    expect(await runSignIn({ email: "a@b.co", password: "x" }, d)).toEqual({
      ok: false,
      error: "Failed to fetch",
    });
  });

  it("reports a viewer lookup failure instead of routing blind", async () => {
    const d = deps({ getSession: vi.fn().mockRejectedValue(new Error("gateway 503")) });

    expect(await runSignIn({ email: "a@b.co", password: "x" }, d)).toEqual({
      ok: false,
      error: "gateway 503",
    });
  });
});

describe("runSignUp", () => {
  it("lands a brand-new account on the home screen, with no viewer lookup", async () => {
    const d = deps();

    expect(await runSignUp({ email: "a@b.co", password: "x" }, d)).toEqual({
      ok: true,
      route: "/",
    });
    expect(d.getSession).not.toHaveBeenCalled();
  });

  it("uses the account-specific fallback when the server sends no message", async () => {
    const d = deps({ submit: vi.fn().mockResolvedValue({ data: null, error: {} }) });

    expect(await runSignUp({ email: "a@b.co", password: "x" }, d)).toEqual({
      ok: false,
      error: "Could not create account. Please try again.",
    });
  });
});
