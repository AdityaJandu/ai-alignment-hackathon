import { auth, toNextJsHandler } from "@/lib/auth-server";

/**
 * Next.js Route Handler for Better Auth endpoints.
 * Handles /api/auth/* requests (email auth, sessions, organization switching, callbacks)
 * delegating them to the centralized `@persona-os/auth` instance.
 */
export const { GET, POST } = toNextJsHandler(auth);
