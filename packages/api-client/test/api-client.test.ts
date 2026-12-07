import { dehydrate, QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createApiClient,
  getApiBaseUrl,
  getQueryClient,
  makeQueryClient,
  setClientQueryClient,
  trpcClient,
} from "../src/index";
import {
  createServerCaller,
  createServerTrpc,
  getServerQueryClient,
  serverQueryClientOptions,
} from "../src/server";

describe("@persona-os/api-client", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
    setClientQueryClient(undefined);
  });

  describe("getApiBaseUrl", () => {
    it("defaults to localhost:4000 in server environment when no env set", () => {
      delete process.env.INTERNAL_API_URL;
      delete process.env.NEXT_PUBLIC_API_URL;
      expect(getApiBaseUrl()).toBe("http://localhost:4000");
    });

    it("respects INTERNAL_API_URL in server environment", () => {
      process.env.INTERNAL_API_URL = "http://internal-api.cluster.local:4000";
      expect(getApiBaseUrl()).toBe("http://internal-api.cluster.local:4000");
    });

    it("uses the configured web API URL even with a stale Expo setting", () => {
      delete process.env.INTERNAL_API_URL;
      process.env.EXPO_PUBLIC_API_URL = "https://old-api.example.test";
      process.env.NEXT_PUBLIC_API_URL = "https://api.example.test";
      expect(getApiBaseUrl()).toBe("https://api.example.test");
    });

    it("falls back to empty string in browser when only window is defined", () => {
      Reflect.set(globalThis, "window", {});
      try {
        delete process.env.INTERNAL_API_URL;
        delete process.env.NEXT_PUBLIC_API_URL;
        expect(getApiBaseUrl()).toBe("");
      } finally {
        Reflect.deleteProperty(globalThis, "window");
      }
    });
  });

  describe("trpcClient credentials", () => {
    /** Runs one tRPC query against a stubbed transport and returns the credentials it asked for. */
    async function captureCredentials(): Promise<RequestInit["credentials"]> {
      const originalFetch = globalThis.fetch;
      let credentials: RequestInit["credentials"];
      const body = JSON.stringify([{ result: { data: { json: { user: null } } } }]);
      const stubFetch: typeof globalThis.fetch = (_input, init) => {
        credentials = init?.credentials;
        return Promise.resolve(
          new Response(body, { status: 200, headers: { "content-type": "application/json" } }),
        );
      };
      globalThis.fetch = stubFetch;
      try {
        await trpcClient.auth.session.query();
      } finally {
        globalThis.fetch = originalFetch;
      }
      return credentials;
    }

    it("omits cookies when there is no DOM", async () => {
      expect(await captureCredentials()).toBe("omit");
    });

    it("sends cookies in a browser, where the session lives in a cookie", async () => {
      Reflect.set(globalThis, "document", {});
      try {
        expect(await captureCredentials()).toBe("include");
      } finally {
        Reflect.deleteProperty(globalThis, "document");
      }
    });
  });

  describe("makeQueryClient", () => {
    it("configures canonical defaults for TanStack Query", () => {
      const qc = makeQueryClient();
      const defaultOptions = qc.getDefaultOptions();

      expect(defaultOptions.queries?.staleTime).toBe(30000);
      expect(defaultOptions.queries?.refetchOnWindowFocus).toBe(false);
    });

    it("does not retry 401, 403, or 404 HTTP errors", () => {
      const qc = makeQueryClient();
      const retryFn = qc.getDefaultOptions().queries?.retry;
      expect(typeof retryFn).toBe("function");

      if (typeof retryFn === "function") {
        expect(
          retryFn(0, Object.assign(new Error("http error"), { data: { httpStatus: 401 } })),
        ).toBe(false);
        expect(
          retryFn(0, Object.assign(new Error("http error"), { data: { httpStatus: 403 } })),
        ).toBe(false);
        expect(
          retryFn(0, Object.assign(new Error("http error"), { data: { httpStatus: 404 } })),
        ).toBe(false);
        expect(
          retryFn(0, Object.assign(new Error("http error"), { data: { httpStatus: 500 } })),
        ).toBe(true);
        expect(
          retryFn(1, Object.assign(new Error("http error"), { data: { httpStatus: 500 } })),
        ).toBe(true);
        expect(
          retryFn(2, Object.assign(new Error("http error"), { data: { httpStatus: 500 } })),
        ).toBe(false);
      }
    });
  });

  describe("Server helpers", () => {
    it("returns a request-scoped QueryClient via getServerQueryClient", () => {
      const client = getServerQueryClient();
      expect(client).toBeDefined();
      expect(client.getDefaultOptions().queries?.staleTime).toBe(30000);
    });

    it("creates server-side tRPC options proxy", () => {
      const trpc = createServerTrpc();
      expect(trpc).toBeDefined();
      expect(trpc.auth).toBeDefined();
    });

    it("creates server caller factory", async () => {
      const caller = await createServerCaller();
      expect(caller).toBeDefined();
      expect(caller.auth).toBeDefined();
    });
  });

  describe("SSR dehydration", () => {
    it("dehydrates in-flight queries so a non-blocking prefetch still reaches the client", () => {
      const queryClient = new QueryClient(serverQueryClientOptions);
      // Never settles: the query is still pending when the Server Component finishes rendering.
      void queryClient.query({ queryKey: ["slow"], queryFn: () => new Promise(() => {}) });

      const state = dehydrate(queryClient);

      expect(state.queries.some((entry) => entry.queryHash === '["slow"]')).toBe(true);
    });

    it("still dehydrates settled queries", async () => {
      const queryClient = new QueryClient(serverQueryClientOptions);
      await queryClient.query({ queryKey: ["fast"], queryFn: async () => "done" });

      const state = dehydrate(queryClient);

      expect(state.queries.some((entry) => entry.queryHash === '["fast"]')).toBe(true);
    });
  });

  describe("getQueryClient client environment handling", () => {
    it("reuses a singleton query client in the browser", () => {
      vi.stubGlobal("window", {});
      try {
        const client1 = getQueryClient();
        const client2 = getQueryClient();
        expect(client1).toBe(client2);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("creates a new query client per server request", () => {
      const client1 = getQueryClient();
      const client2 = getQueryClient();
      expect(client1).not.toBe(client2);
    });
  });

  describe("createApiClient options & headers", () => {
    it("strips trailing slashes from apiUrl and builds canonical trpc endpoint", async () => {
      let requestedUrl = "";
      const stubFetch: NonNullable<Parameters<typeof createApiClient>[0]>["fetch"] = (input) => {
        requestedUrl =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const body = JSON.stringify([{ result: { data: { json: { user: null } } } }]);
        return Promise.resolve(
          new Response(body, { status: 200, headers: { "content-type": "application/json" } }),
        );
      };
      const client = createApiClient({ apiUrl: "http://api.example.com///", fetch: stubFetch });
      await client.auth.session.query();
      const parsedUrl = new URL(requestedUrl);
      expect(parsedUrl.origin).toBe("http://api.example.com");
      expect(parsedUrl.pathname).toBe("/trpc/auth.session");
    });

    it("forwards explicit authorization headers", async () => {
      let capturedHeaders = new Headers();

      const stubFetch: NonNullable<Parameters<typeof createApiClient>[0]>["fetch"] = (
        _input,
        init,
      ) => {
        capturedHeaders = new Headers(init?.headers);
        const body = JSON.stringify([{ result: { data: { json: { user: null } } } }]);
        return Promise.resolve(
          new Response(body, { status: 200, headers: { "content-type": "application/json" } }),
        );
      };

      const client = createApiClient({
        fetch: stubFetch,
        getHeaders: () => ({ Authorization: "CustomKey xyz" }),
      });

      await client.auth.session.query();
      expect(capturedHeaders.get("authorization")).toBe("CustomKey xyz");
    });

    it("allows explicit clientQueryClient injection in client environment", () => {
      const originalWindow = globalThis.window;
      try {
        Reflect.set(globalThis, "window", {});
        const customClient = new QueryClient();
        setClientQueryClient(customClient);
        expect(getQueryClient()).toBe(customClient);
      } finally {
        setClientQueryClient(undefined);
        if (originalWindow === undefined) {
          Reflect.deleteProperty(globalThis, "window");
        } else {
          Reflect.set(globalThis, "window", originalWindow);
        }
      }
    });

    it("createServerCaller forwards options cleanly without overwriting with undefined", async () => {
      const caller = await createServerCaller(undefined, null, { ip: "198.51.100.1" });
      expect(caller).toBeDefined();
    });
  });
});
