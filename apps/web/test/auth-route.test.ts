import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authHandler: vi.fn(),
}));

vi.mock("@persona-os/auth", () => ({
  auth: {
    handler: mocks.authHandler,
  },
  toNextJsHandler: (authInstance: { handler: typeof mocks.authHandler }) => ({
    GET: (request: Request) => authInstance.handler(request),
    POST: (request: Request) => authInstance.handler(request),
  }),
}));

import { GET, POST } from "../src/app/api/auth/[...all]/route";

describe("Web Better Auth Route Handler", () => {
  it("routes GET /api/auth/session through auth.handler and returns response", async () => {
    const mockResponse = new Response(JSON.stringify({ user: null }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
    mocks.authHandler.mockResolvedValueOnce(mockResponse);

    const request = new Request("http://localhost:3000/api/auth/session");
    const response = await GET(request);

    expect(mocks.authHandler).toHaveBeenCalledWith(request);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({ user: null });
  });

  it("routes POST /api/auth/sign-in through auth.handler and returns response", async () => {
    const mockResponse = new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
    mocks.authHandler.mockResolvedValueOnce(mockResponse);

    const request = new Request("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      body: JSON.stringify({ email: "test@example.com" }),
    });
    const response = await POST(request);

    expect(mocks.authHandler).toHaveBeenCalledWith(request);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({ ok: true });
  });
});
