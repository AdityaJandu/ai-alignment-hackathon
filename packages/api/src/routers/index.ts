import { createTRPCRouter, publicProcedure } from "../init";
import { authRouter } from "./auth";

import { evaluationRouter } from "./evaluation";
import { feedbackRouter } from "./feedback";
import { integrationsRouter } from "./integrations";
import { memoryRouter } from "./memory";
import { onboardingRouter, personaRouter } from "./persona";

export const appRouter = createTRPCRouter({
  health: publicProcedure.query(() => ({
    status: "ok",
    timestamp: new Date().toISOString(),
  })),
  auth: authRouter,
  onboarding: onboardingRouter,
  persona: personaRouter,
  feedback: feedbackRouter,
  integrations: integrationsRouter,
  evaluation: evaluationRouter,
  memory: memoryRouter,
});

export type AppRouter = typeof appRouter;

export { authRouter } from "./auth";
