import { createTRPCRouter, publicProcedure } from "../init";
import { authRouter } from "./auth";

export const appRouter = createTRPCRouter({
  health: publicProcedure.query(() => ({
    status: "ok",
    timestamp: new Date().toISOString(),
  })),
  auth: authRouter,
});

export type AppRouter = typeof appRouter;

export { authRouter } from "./auth";
