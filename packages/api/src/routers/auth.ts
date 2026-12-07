import { publicSession } from "@persona-os/auth";
import { createTRPCRouter, protectedProcedure, publicProcedure } from "../init";

const viewer = publicProcedure.query(({ ctx }) => ({
  user: ctx.auth?.user ?? null,
  session: ctx.auth ? publicSession(ctx.auth.session) : null,
}));

export const authRouter = createTRPCRouter({
  session: viewer,
  me: protectedProcedure.query(({ ctx }) => ({
    user: ctx.user,
    session: publicSession(ctx.auth.session),
  })),
  viewer,
});
