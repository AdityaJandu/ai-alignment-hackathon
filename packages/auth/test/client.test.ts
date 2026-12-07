import { describe, expect, it, vi } from "vitest";

/**
 * Re-imports the auth client with or without a DOM and reports the credentials better-auth asked
 * for. Both the stub and the flag must be set before the import: better-auth captures `fetch` and
 * reads `fetchOptions` when the client module is first evaluated.
 */
async function captureCredentials(hasDocument: boolean): Promise<RequestInit["credentials"]> {
  if (hasDocument) {
    Reflect.set(globalThis, "document", {});
  } else {
    Reflect.deleteProperty(globalThis, "document");
  }

  const originalFetch = globalThis.fetch;
  let credentials: RequestInit["credentials"];
  const stubFetch: typeof globalThis.fetch = (...args) => {
    credentials = args[1]?.credentials;
    return Promise.resolve(new Response("null", { status: 200 }));
  };
  globalThis.fetch = stubFetch;

  try {
    vi.resetModules();
    const { authClient } = await import("../src/client");
    await authClient.getSession();
  } finally {
    globalThis.fetch = originalFetch;
    Reflect.deleteProperty(globalThis, "document");
  }
  return credentials;
}

describe("authClient credentials", () => {
  it("omits cookies when there is no DOM, as on React Native", async () => {
    expect(await captureCredentials(false)).toBe("omit");
  });

  it("sends cookies in a browser, where the session lives in a cookie", async () => {
    expect(await captureCredentials(true)).toBe("include");
  });
});
