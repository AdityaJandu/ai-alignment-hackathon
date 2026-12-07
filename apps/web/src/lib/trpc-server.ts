import {
  createServerCaller,
  createServerTrpc,
  getServerQueryClient,
} from "@persona-os/api-client/server";
import type { Session } from "@persona-os/auth";
import type { QueryClient } from "@tanstack/react-query";
import { headers } from "next/headers";
import { getSession, publicSession } from "./auth-server";
import { firePrefetch } from "./live-query";

export { dehydrate, HydrationBoundary } from "@tanstack/react-query";
export { firePrefetch };

export const getQueryClient = getServerQueryClient;

/**
 * Seeds the resolved session into the request-scoped QueryClient so hydrated client
 * components read auth state synchronously instead of refetching. Nothing consumes the
 * auth.session query yet, but the seeding stays for the day one does.
 */
export function seedSession(
  queryClient: QueryClient,
  trpc: ReturnType<typeof createServerTrpc>,
  session: Session,
): void {
  if (!session?.user) return;
  queryClient.setQueryData(trpc.auth.session.queryKey(), {
    user: session.user,
    session: publicSession(session.session),
  });
}

/**
 * Server-side tRPC options proxy for queryClient.query(...) in Next.js Server Components.
 * Automatically injects Next.js request headers and pre-resolved session into tRPC context.
 */
export async function getTrpcServer(auth?: Session | null) {
  const reqHeaders = await headers();
  const session = auth !== undefined ? auth : await getSession();
  return createServerTrpc(reqHeaders, session);
}

/**
 * Direct server-side caller for Server Actions and Route Handlers.
 */
export async function getTrpcCaller(auth?: Session | null) {
  const reqHeaders = await headers();
  const session = auth !== undefined ? auth : await getSession();
  return createServerCaller(reqHeaders, session);
}
