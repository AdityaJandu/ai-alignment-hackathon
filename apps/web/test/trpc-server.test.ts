import { createServerTrpc } from "@persona-os/api-client/server";
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it } from "vitest";

import { firePrefetch, seedSession } from "../src/lib/trpc-server";

/**
 * Contract tests for the web server prefetch helpers.
 *
 * `firePrefetch` starts a Server Component prefetch without blocking the render and must
 * swallow rejections so a failed fire-and-forget prefetch never becomes an unhandled
 * rejection. `seedSession` primes the request-scoped QueryClient with the resolved session
 * so hydrated client components read auth state synchronously once a client consumer lands.
 *
 * Both helpers are exercised against a real `QueryClient` and the real tRPC options proxy
 * (`queryKey()` derivation needs no request context), so no type assertions are required.
 */

function makeSessionFixtures() {
  const session = {
    id: "sess_1",
    expiresAt: new Date("2026-12-01T00:00:00.000Z"),
    token: "test-token",
    createdAt: new Date("2026-10-28T00:00:00.000Z"),
    updatedAt: new Date("2026-10-28T00:00:00.000Z"),
    ipAddress: null,
    userAgent: null,
    userId: "usr_1",
    activeOrganizationId: "org_1",
  };
  const user = {
    id: "usr_1",
    name: "Executive",
    email: "executive@example.test",
    emailVerified: true,
    image: null,
    createdAt: new Date("2026-10-01T00:00:00.000Z"),
    updatedAt: new Date("2026-10-28T00:00:00.000Z"),
  };
  return { session, user };
}

describe("firePrefetch", () => {
  it("starts the supplied operation and returns before it settles", async () => {
    let settled = false;
    const operation = (async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      settled = true;
      return "payload";
    })();

    expect(() => firePrefetch(operation)).not.toThrow();
    expect(settled).toBe(false);

    await operation;
    expect(settled).toBe(true);
  });

  it("does not turn a rejected prefetch into an unhandled rejection", async () => {
    const unhandled: unknown[] = [];
    const handler = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", handler);

    try {
      firePrefetch(Promise.reject(new Error("prefetch failed")));
      // Let the rejected promise settle; a missing .catch would fire `unhandledRejection`.
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).toHaveLength(0);
    } finally {
      process.off("unhandledRejection", handler);
    }
  });
});

describe("seedSession", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient();
    queryClient.clear();
  });

  it("primes the request-scoped query client with the resolved session", async () => {
    const { session, user } = makeSessionFixtures();
    const trpc = createServerTrpc();

    seedSession(queryClient, trpc, { user, session });

    const cached = queryClient.getQueryData(trpc.auth.session.queryKey());
    expect(cached?.session).not.toHaveProperty("token");
    expect(cached).toMatchObject({
      user: { id: "usr_1", name: "Executive" },
      session: { id: "sess_1", activeOrganizationId: "org_1" },
    });
  });

  it("seeds nothing when the session carries no user", async () => {
    const { createServerTrpc } = await import("@persona-os/api-client/server");

    seedSession(queryClient, createServerTrpc(), null);

    expect(
      queryClient.getQueryData(
        (await import("@persona-os/api-client/server")).createServerTrpc().auth.session.queryKey(),
      ),
    ).toBeUndefined();
  });
});
