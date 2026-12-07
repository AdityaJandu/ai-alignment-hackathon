import { createAuthClient } from "better-auth/react";

/**
 * Reads the two browser globals this client probes without asserting anything about `globalThis`.
 *
 * `packages/auth` compiles without the DOM lib, so neither `document` nor `location` is declared
 * there even though every browser defines them, and `globalThis` cannot be annotated as a shape
 * whose properties are all optional. `Reflect.get` returns `any`; binding it to `unknown` here
 * confines that to one line, and each value is then checked before use.
 */
const location: unknown = Reflect.get(globalThis, "location");
const locationOrigin: unknown =
  typeof location === "object" && location !== null && "origin" in location
    ? location.origin
    : undefined;
const browserOrigin = typeof locationOrigin === "string" ? locationOrigin : undefined;

const hasDom = typeof Reflect.get(globalThis, "document") !== "undefined";

let authTokenGetter: (() => string | null | Promise<string | null>) | undefined;

/**
 * Registers a token provider for non-browser platforms (such as Expo React Native)
 * that persist authentication tokens in native secure storage rather than cookies.
 *
 * @param getter - Async or sync callback returning the stored bearer token string.
 */
export function setAuthTokenGetter(getter: () => string | null | Promise<string | null>) {
  authTokenGetter = getter;
}

/**
 * Universal Better Auth client instance for Web and Mobile React applications.
 * Resolves API URL based on runtime environment (Expo, Next.js, or browser origin)
 * and attaches Bearer authorization headers when a token getter is registered.
 */
export const authClient = createAuthClient({
  baseURL:
    process.env.EXPO_PUBLIC_API_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    browserOrigin ??
    "http://localhost:4000",
  fetchOptions: {
    /**
     * Without a DOM the client is React Native, whose session lives in secure storage as a bearer
     * token. Best-effort: React Native has historically listed `omit` as unreliable, so this only
     * lowers the odds of a sign-in cookie outliving sign-out.
     */
    credentials: hasDom ? "include" : "omit",
    auth: {
      type: "Bearer",
      token: async () => {
        const token = authTokenGetter ? await authTokenGetter() : undefined;
        return token ?? undefined;
      },
    },
  },
});

export const { signIn, signUp, useSession, signOut } = authClient;
