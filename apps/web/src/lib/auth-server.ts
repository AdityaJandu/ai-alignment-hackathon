import {
  auth,
  getSession as getAuthSession,
  type Session,
  toNextJsHandler,
} from "@persona-os/auth";
import { headers } from "next/headers";
import { cache } from "react";

/**
 * Server-side session resolver and Better Auth handler gateway for Next.js Server
 * Components and Route Handlers. `getSession` resolves from the Upstash Redis session
 * cache (180s TTL) and is memoized per request by React `cache()`.
 */
export type { Session };
export { auth, toNextJsHandler };

export const getSession = cache(async (): Promise<Session> => {
  const reqHeaders = await headers();
  return getAuthSession(reqHeaders);
});
