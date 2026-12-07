import { QueryClient } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import superjson from "superjson";
import { afterEach, vi } from "vitest";
import HomePage from "@/app/page";
import { getSession } from "@/lib/auth-server";
import { ApiProvider } from "@/lib/trpc-client";

const createdAt = "2026-11-27T00:00:00.000Z";
const user = {
  id: "pilot",
  name: "Pilot User",
  email: "pilot@example.test",
  emailVerified: true,
  image: null,
  createdAt: new Date(createdAt),
  updatedAt: new Date(createdAt),
};
const session = {
  id: "test-session",
  userId: user.id,
  token: "test-session-token",
  expiresAt: new Date("2027-01-01T00:00:00.000Z"),
  createdAt: new Date(createdAt),
  updatedAt: new Date(createdAt),
  ipAddress: null,
  userAgent: null,
};

export const firstVersion = {
  schemaVersion: 1,
  version: 1,
  preferences: { global: { tone: "warm" }, coding: {} },
  source: "onboarding",
  learning: true,
  policyVersion: "v1",
  createdAt,
} as const;

vi.mock("@/lib/auth-server", () => ({ getSession: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  redirect: (path: string) => {
    throw new Error(`Redirected to ${path}`);
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

export function rpcError(message: string, code = "CONFLICT", httpStatus = 409) {
  return { error: superjson.serialize({ code: -32000, message, data: { code, httpStatus } }) };
}

export function loadHome(authenticated: boolean) {
  vi.mocked(getSession).mockResolvedValueOnce(authenticated ? { user, session } : null);
  return HomePage();
}

export async function renderHome(overrides: Record<string, (input: unknown) => unknown> = {}) {
  const routes: typeof overrides = {
    "auth.viewer": () => ({ user, session }),
    "onboarding.status": () => ({ complete: true }),
    "persona.active": () => firstVersion,
    "persona.history": () => [{ version: 1, source: "onboarding", createdAt, policyVersion: "v1" }],
    ...overrides,
  };

  vi.stubGlobal("fetch", async (request: string, options?: RequestInit) => {
    const url = new URL(request, "https://persona.example.test");
    const batch = url.pathname.replace("/trpc/", "").split(",");
    const body = typeof options?.body === "string" ? options.body : url.searchParams.get("input");
    const inputs: Record<string, ReturnType<typeof superjson.serialize>> = JSON.parse(body ?? "{}");
    const results = await Promise.all(
      batch.map(async (path, index) => {
        const payload = inputs[index];
        const handler = routes[path];
        if (!handler) return rpcError(`Unexpected RPC ${path}`, "NOT_FOUND", 404);
        const data = await handler(payload ? superjson.deserialize(payload) : undefined);
        if (typeof data === "object" && data !== null && "error" in data) return data;
        return { result: { data: superjson.serialize(data) } };
      }),
    );
    return Response.json(results);
  });

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(<ApiProvider queryClient={queryClient}>{await loadHome(true)}</ApiProvider>);
  return queryClient;
}
