import {
  auth,
  getSession as getAuthSession,
  publicSession,
  type Session,
  toNextJsHandler,
} from "@persona-os/auth";
import { headers } from "next/headers";
import { cache } from "react";

/**
 * Server-side session resolver and Better Auth handler gateway for Next.js Server
 * Components and Route Handlers. React memoizes the verified session per request.
 */
export type { Session };
export { auth, publicSession, toNextJsHandler };

export const getSession = cache(async (): Promise<Session> => {
  const reqHeaders = await headers();
  return getAuthSession(reqHeaders);
});
