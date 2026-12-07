import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "./routers";

export { fastifyTRPCPlugin } from "@trpc/server/adapters/fastify";

export {
  type CreateTRPCContextOptions,
  createTRPCContext,
  type SessionWithUser,
  type TRPCContext,
} from "./context";

export {
  appErrorToTRPCError,
  mapAppErrors,
} from "./errors";

export {
  baseProcedure,
  createCallerFactory,
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
  rateLimitedProcedure,
  rateLimitedProtectedProcedure,
} from "./init";

export {
  type AppRouter,
  appRouter,
  authRouter,
} from "./routers";

export type RouterInputs = inferRouterInputs<AppRouter>;
export type RouterOutputs = inferRouterOutputs<AppRouter>;

export type { PersonaServices } from "./browser";
