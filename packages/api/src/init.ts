import { generalRateLimit } from "@persona-os/platform";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TRPCContext } from "./context";

const t = initTRPC.context<TRPCContext>().create({
  transformer: superjson,
  errorFormatter({ shape }) {
    const isInternal = shape.data.httpStatus >= 500;
    return {
      ...shape,
      message:
        isInternal && process.env.NODE_ENV === "production"
          ? "Internal server error"
          : shape.message,
    };
  },
});

export const createTRPCRouter = t.router;
export const createCallerFactory = t.createCallerFactory;
export const createMiddleware = t.middleware;

/**
 * Public procedure accessible without session authentication.
 */
export const publicProcedure = t.procedure;
export const baseProcedure = publicProcedure;

/**
 * Protected procedure ensuring an authenticated session exists.
 * Throws TRPCError UNAUTHORIZED if ctx.auth is missing or invalid.
 * Attaches validated `ctx.user` to downstream handlers.
 */
export const protectedProcedure = publicProcedure.use(async ({ ctx, next }) => {
  const session = ctx.auth;

  if (!session?.user?.id) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Unauthorized",
    });
  }

  return next({
    ctx: {
      ...ctx,
      auth: session,
      user: session.user,
    },
  });
});

/**
 * Rate-limited user procedure allowing up to 30 requests per minute per user on a specific route.
 * Throws TRPCError TOO_MANY_REQUESTS when quota is exceeded.
 */
export const rateLimitedProcedure = protectedProcedure.use(async ({ ctx, path, next }) => {
  const identifier = `${ctx.auth.user.id}:${path}`;
  const { success } = await generalRateLimit.limit(identifier);

  if (!success) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many requests. Please slow down and try again shortly.",
    });
  }

  return next({ ctx });
});
export const rateLimitedProtectedProcedure = rateLimitedProcedure;
