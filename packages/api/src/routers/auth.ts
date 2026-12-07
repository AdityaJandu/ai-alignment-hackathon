import { getSession } from "@vantage/auth";
import { mapAppErrors } from "../errors";
import { createTRPCRouter, protectedProcedure, publicProcedure } from "../init";

/**
 * Authentication tRPC router.
 */
export const authRouter = createTRPCRouter({
  /** Returns the current session and user object without requiring authentication. */
  session: publicProcedure.query(({ ctx }) =>
    mapAppErrors(async () => {
      const session = ctx.auth ?? (ctx.headers ? await getSession(ctx.headers) : null);
      return {
        user: session?.user ?? null,
        session: session?.session ?? null,
      };
    }),
  ),

  /** Returns user details for the authenticated user, throwing UNAUTHORIZED if not logged in. */
  me: protectedProcedure.query(({ ctx }) =>
    mapAppErrors(async () => {
      const session = ctx.auth ?? (ctx.headers ? await getSession(ctx.headers) : null);
      return {
        user: ctx.user ?? session?.user,
        session: session?.session ?? ctx.auth.session,
      };
    }),
  ),

  /**
   * Primary viewer bootstrap query for web and mobile clients.
   * Returns user profile and active session in a single round-trip.
   */
  viewer: publicProcedure.query(({ ctx }) =>
    mapAppErrors(async () => {
      const session = ctx.auth ?? (ctx.headers ? await getSession(ctx.headers) : null);
      return {
        user: session?.user ?? null,
        session: session?.session ?? null,
      };
    }),
  ),
});
