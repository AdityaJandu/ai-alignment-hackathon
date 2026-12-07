import { auth } from "@persona-os/auth";
import { describe, expect, it, vi } from "vitest";
import { createTRPCContext } from "../src/context";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
}));

vi.mock("@persona-os/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@persona-os/auth")>();
  return {
    ...actual,
    auth: { api: { getSession: mocks.getSession } },
    getSession: vi.fn(async (headers: Headers | Record<string, string | string[] | undefined>) => {
      try {
        if (typeof Headers !== "undefined" && headers instanceof Headers) {
          return await mocks.getSession({ headers });
        }
        const h = new Headers();
        for (const [key, value] of Object.entries(headers)) {
          if (typeof value === "string") {
            h.set(key, value);
          }
        }
        return await mocks.getSession({ headers: h });
      } catch {
        return null;
      }
    }),
  };
});

describe("tRPC context creation", () => {
  it("resolves request metadata and session", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(null);
    const context = await createTRPCContext({
      req: { headers: { cookie: "test-cookie" }, id: "trace-1", ip: "127.0.0.2" },
    });
    expect(context.traceId).toBe("trace-1");
    expect(context.ip).toBe("127.0.0.2");
    expect(auth.api.getSession).toHaveBeenCalledWith({
      headers: new Headers({ cookie: "test-cookie" }),
    });
    expect(context.auth).toBeNull();
  });

  it("keeps failed session lookup unauthenticated", async () => {
    vi.mocked(auth.api.getSession).mockRejectedValue(new Error("Session unavailable"));
    const context = await createTRPCContext({});
    expect(context.auth).toBeNull();
  });

  it("uses pre-resolved auth session directly without calling getSession", async () => {
    vi.mocked(auth.api.getSession).mockClear();
    const mockAuth = {
      user: {
        id: "u-123",
        email: "test@example.com",
        name: "Test User",
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      session: {
        id: "s-123",
        userId: "u-123",
        token: "tok-123",
        expiresAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    };
    const context = await createTRPCContext({
      headers: { cookie: "test-cookie" },
      auth: mockAuth,
    });
    expect(context.auth).toBe(mockAuth);
    expect(auth.api.getSession).not.toHaveBeenCalled();
  });
});

describe("client-supplied context inputs are distrusted", () => {
  it("prefers the transport's own ip over a spoofable x-forwarded-for header", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(null);
    const context = await createTRPCContext({
      req: {
        headers: { "x-forwarded-for": "6.6.6.6" },
        id: "trace-ip",
        ip: "203.0.113.7",
      },
    });
    expect(context.ip).toBe("203.0.113.7");
  });

  it("keeps only the proxy-appended entry of a comma-separated forwarded list", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(null);
    const context = await createTRPCContext({
      headers: { "x-forwarded-for": "6.6.6.6, 10.0.0.4" },
    });
    expect(context.ip).toBe("10.0.0.4");
  });

  it("rejects a malformed client trace id and generates one instead", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(null);
    const context = await createTRPCContext({
      headers: { "x-trace-id": "!!!not a trace id!!!" },
    });
    expect(context.traceId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("accepts a well-formed trace id from a Headers instance, not only plain objects", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(null);
    const context = await createTRPCContext({
      headers: new Headers({ "x-trace-id": "trace-abc-123" }),
    });
    expect(context.traceId).toBe("trace-abc-123");
  });

  it("aborts request abortSignal when raw response emits close event before response has ended", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(null);
    let closeListener: (() => void) | undefined;
    const req = { headers: {} };
    const res = {
      raw: {
        writableEnded: false,
        once: vi.fn((event: string, listener: () => void) => {
          if (event === "close") closeListener = listener;
        }),
      },
    };
    const context = await createTRPCContext({ req, res });
    expect(context.abortSignal?.aborted).toBe(false);
    closeListener?.();
    expect(context.abortSignal?.aborted).toBe(true);
  });

  it("does not abort request abortSignal when raw response emits close after response ended", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(null);
    let closeListener: (() => void) | undefined;
    const req = { headers: {} };
    const res = {
      raw: {
        writableEnded: true,
        once: vi.fn((event: string, listener: () => void) => {
          if (event === "close") closeListener = listener;
        }),
      },
    };
    const context = await createTRPCContext({ req, res });
    expect(context.abortSignal?.aborted).toBe(false);
    closeListener?.();
    expect(context.abortSignal?.aborted).toBe(false);
  });

  it("uses provided abortSignal directly without creating internal controller", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(null);
    const externalController = new AbortController();
    const req = {
      headers: {},
      raw: {
        once: vi.fn(),
      },
    };
    const context = await createTRPCContext({ req, abortSignal: externalController.signal });
    expect(context.abortSignal).toBe(externalController.signal);
    expect(req.raw.once).not.toHaveBeenCalled();
  });
});
