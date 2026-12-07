import { describe, expect, it, vi } from "vitest";

import { runSignOut } from "@/lib/sign-out";

describe("runSignOut", () => {
  it("revokes the session then purges caches", async () => {
    const purgeCaches = vi.fn();
    const revokeSession = vi.fn().mockResolvedValue(undefined);

    await runSignOut({ revokeSession, purgeCaches });

    expect(revokeSession).toHaveBeenCalled();
    expect(purgeCaches).toHaveBeenCalled();
  });

  it("purges caches even when the server revocation rejects", async () => {
    const purgeCaches = vi.fn();

    await expect(
      runSignOut({
        revokeSession: vi.fn().mockRejectedValue(new Error("offline")),
        purgeCaches,
      }),
    ).rejects.toThrow("offline");
    expect(purgeCaches).toHaveBeenCalled();
  });
});
