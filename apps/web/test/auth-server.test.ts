import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
  getAuthSession: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: mocks.headers,
}));

vi.mock("@persona-os/auth", () => ({
  getSession: mocks.getAuthSession,
}));

import { getSession } from "../src/lib/auth-server";

describe("apps/web getSession helper", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("forwards Next.js request headers to @persona-os/auth getSession", async () => {
    const mockHeaders = new Headers({ cookie: "better-auth.session_token=test-123" });
    mocks.headers.mockResolvedValue(mockHeaders);
    const mockSession = {
      user: { id: "user-1", email: "test@example.test" },
      session: { id: "session-1", activeOrganizationId: "org-1" },
    };
    mocks.getAuthSession.mockResolvedValue(mockSession);

    const result = await getSession();

    expect(mocks.headers).toHaveBeenCalledOnce();
    expect(mocks.getAuthSession).toHaveBeenCalledWith(mockHeaders);
    expect(result).toEqual(mockSession);
  });

  it("returns null when no session is active", async () => {
    mocks.headers.mockResolvedValue(new Headers());
    mocks.getAuthSession.mockResolvedValue(null);

    const result = await getSession();

    expect(result).toBeNull();
  });
});
