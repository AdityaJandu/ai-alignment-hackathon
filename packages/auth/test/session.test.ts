import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ lookup: vi.fn(), readCache: vi.fn() }));
vi.mock("@persona-os/platform", async (original) => ({
  ...(await original<typeof import("@persona-os/platform")>()),
  getCachedData: mocks.readCache,
}));
vi.mock("../src/index", () => ({ auth: { api: { getSession: mocks.lookup } } }));

import { getSession } from "../src/session";

it("does not authorize a session after Better Auth revokes it even if Redis still has a hit", async () => {
  mocks.readCache.mockResolvedValue({
    user: { id: "former-viewer" },
    session: { expiresAt: new Date("2099-01-01T00:00:00Z") },
  });
  mocks.lookup.mockResolvedValue(null);
  expect(await getSession({ cookie: "better-auth.session_token=revoked-session" })).toBeNull();
});

it("passes browser cookies and bearer headers to the authoritative verifier", async () => {
  const session = { user: { id: "current-viewer" } };
  mocks.lookup.mockResolvedValueOnce(session).mockResolvedValueOnce(session);
  expect(await getSession({ cookie: "better-auth.session_token=signed" })).toEqual(session);
  expect(mocks.lookup.mock.calls.at(-1)?.[0].headers.get("cookie")).toBe(
    "better-auth.session_token=signed",
  );
  expect(await getSession({ authorization: "Bearer demo-session" })).toEqual(session);
  expect(mocks.lookup.mock.calls.at(-1)?.[0].headers.get("authorization")).toBe(
    "Bearer demo-session",
  );
});
