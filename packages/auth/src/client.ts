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

/** Better Auth client for the web app's cookie-backed session. */
export const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_API_URL ?? browserOrigin ?? "http://localhost:4000",
  fetchOptions: {
    credentials: hasDom ? "include" : "omit",
  },
});

export const { signIn, signUp, useSession, signOut } = authClient;
