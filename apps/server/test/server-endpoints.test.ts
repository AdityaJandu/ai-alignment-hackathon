import { describe, expect, it, vi } from "vitest";

// The 429 ceiling test needs the in-memory limiter; locally exported Upstash credentials would
// turn every limit call into real network I/O against shared counters.
vi.hoisted(() => {
  process.env.UPSTASH_REDIS_REST_URL = "";
  process.env.UPSTASH_REDIS_REST_TOKEN = "";
});

const authMocks = vi.hoisted(() => ({
  authHandler: vi.fn(),
}));

vi.mock("@persona-os/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@persona-os/auth")>();
  return {
    ...actual,
    auth: { ...actual.auth, handler: authMocks.authHandler },
  };
});

import { buildServer, logTRPCError } from "../src/app";

describe("apps/server HTTP Endpoints", () => {
  it("GET /health returns status ok with matching x-trace-id", async () => {
    const server = await buildServer({ logger: false });
    const response = await server.inject({
      method: "GET",
      url: "/health",
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.status).toBe("ok");
    expect(body.traceId).toBeDefined();
    expect(body.timestamp).toBeDefined();

    expect(response.headers["x-trace-id"]).toBe(body.traceId);
    await server.close();
  });

  it("forwards /api/auth/* requests to auth.handler with request headers and cookies", async () => {
    const mockAuthResponse = new Response(
      JSON.stringify({ user: { id: "u-1" }, session: { id: "s-1" } }),
      {
        status: 200,
        headers: { "content-type": "application/json", "set-cookie": "session=xyz; Path=/" },
      },
    );
    authMocks.authHandler.mockResolvedValue(mockAuthResponse);

    const server = await buildServer({ logger: false });
    const response = await server.inject({
      method: "GET",
      url: "/api/auth/session",
      headers: { cookie: "session=xyz" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.headers["set-cookie"]).toBe("session=xyz; Path=/");

    const body = JSON.parse(response.payload);
    expect(body.user.id).toBe("u-1");
    expect(authMocks.authHandler).toHaveBeenCalled();

    await server.close();
  });

  it("keeps every Set-Cookie header from the auth handler, not only the last one", async () => {
    const mockAuthResponse = new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: [
        ["content-type", "application/json"],
        ["set-cookie", "better-auth.session_token=tok.sig; Path=/; HttpOnly"],
        ["set-cookie", "better-auth.csrf_token=csrf; Path=/"],
      ],
    });
    authMocks.authHandler.mockResolvedValue(mockAuthResponse);

    const server = await buildServer({ logger: false });
    const response = await server.inject({
      method: "POST",
      url: "/api/auth/sign-in/email",
      headers: { "content-type": "application/json" },
      payload: { email: "a@b.c", password: "pw" },
    });

    expect(response.statusCode).toBe(200);
    const setCookies = response.headers["set-cookie"];
    const values = Array.isArray(setCookies) ? setCookies : [setCookies];
    expect(values).toEqual(
      expect.arrayContaining([
        "better-auth.session_token=tok.sig; Path=/; HttpOnly",
        "better-auth.csrf_token=csrf; Path=/",
      ]),
    );

    await server.close();
  });

  it("reflects a trusted development origin for credentialed CORS requests", async () => {
    const server = await buildServer({ logger: false });
    const response = await server.inject({
      method: "OPTIONS",
      url: "/trpc/auth.viewer",
      headers: {
        origin: "http://localhost:3000",
        "access-control-request-method": "GET",
      },
    });

    expect(response.statusCode).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
    await server.close();
  });

  it.each(["https://evil.example.net", "flyon://app", "vantage://app", "exp://app"])(
    "does not allow credentialed CORS requests from %s",
    async (origin) => {
      const server = await buildServer({ logger: false });
      const response = await server.inject({
        method: "OPTIONS",
        url: "/trpc/auth.viewer",
        headers: {
          origin,
          "access-control-request-method": "GET",
        },
      });

      expect(response.headers["access-control-allow-origin"]).toBeUndefined();
      await server.close();
    },
  );

  it("logs unexpected tRPC failures at error level", () => {
    const log = { error: vi.fn(), warn: vi.fn() };
    const cause = new Error("Database connection dropped");

    logTRPCError(log, {
      ctx: { traceId: "trace-500", userId: "usr_1" },
      error: { code: "INTERNAL_SERVER_ERROR", message: "Internal server error", cause },
      path: "auth.me",
      type: "query",
    });

    expect(log.error).toHaveBeenCalledWith(
      expect.objectContaining({
        traceId: "trace-500",
        path: "auth.me",
        type: "query",
        userId: "usr_1",
        code: "INTERNAL_SERVER_ERROR",
        err: cause,
      }),
      "tRPC request failed",
    );
    expect(log.warn).not.toHaveBeenCalled();
  });

  it("logs expected client rejections at warn level to keep error noise down", () => {
    const log = { error: vi.fn(), warn: vi.fn() };

    logTRPCError(log, {
      ctx: { traceId: "trace-401" },
      error: { code: "UNAUTHORIZED", message: "Unauthorized" },
      path: "auth.me",
      type: "query",
    });

    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ traceId: "trace-401", code: "UNAUTHORIZED" }),
      "tRPC request rejected",
    );
    expect(log.error).not.toHaveBeenCalled();
  });

  it("returns 429 for /api/auth/* once the per-IP auth ceiling is exceeded", async () => {
    authMocks.authHandler.mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    const server = await buildServer({ logger: false });
    let statusCode = 0;

    for (let attempt = 0; attempt < 12 && statusCode !== 429; attempt += 1) {
      const response = await server.inject({
        method: "POST",
        url: "/api/auth/sign-in/email",
        headers: { "content-type": "application/json" },
        payload: { email: "admin@acme.com", password: "hunter2" },
      });
      statusCode = response.statusCode;
    }

    expect(statusCode).toBe(429);
    await server.close();
  });

  it("still serves /api/auth/sign-out after the per-IP auth ceiling is exceeded", async () => {
    authMocks.authHandler.mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    const server = await buildServer({ logger: false });

    for (let attempt = 0; attempt < 12; attempt += 1) {
      await server.inject({
        method: "POST",
        url: "/api/auth/sign-in/email",
        headers: { "content-type": "application/json" },
        payload: { email: "admin@acme.com", password: "hunter2" },
      });
    }

    const signOut = await server.inject({
      method: "POST",
      url: "/api/auth/sign-out",
      headers: { "content-type": "application/json", authorization: "Bearer session-token" },
      payload: {},
    });

    expect(signOut.statusCode).toBe(200);
    await server.close();
  });
});
