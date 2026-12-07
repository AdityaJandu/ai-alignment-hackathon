import {
  completeSchema,
  eraseSchema,
  restoreSchema,
  updateSchema,
  versionInputSchema,
} from "@persona-os/shared";
import { browserMutation, browserProcedure, service } from "../browser";
import { mapAppErrors } from "../errors";
import { createTRPCRouter } from "../init";

export const onboardingRouter = createTRPCRouter({
  status: browserProcedure.query(({ ctx }) =>
    mapAppErrors(async () => ({
      complete: (await service(ctx, "persona").active(ctx.actor)) !== null,
    })),
  ),
  complete: browserMutation
    .input(completeSchema)
    .mutation(({ ctx, input }) =>
      mapAppErrors(() => service(ctx, "persona").complete(ctx.actor, input)),
    ),
});

export const personaRouter = createTRPCRouter({
  active: browserProcedure.query(({ ctx }) =>
    mapAppErrors(() => service(ctx, "persona").active(ctx.actor)),
  ),
  history: browserProcedure.query(({ ctx }) =>
    mapAppErrors(() => service(ctx, "persona").history(ctx.actor)),
  ),
  update: browserMutation
    .input(updateSchema)
    .mutation(({ ctx, input }) =>
      mapAppErrors(() => service(ctx, "persona").update(ctx.actor, input)),
    ),
  diff: browserProcedure
    .input(versionInputSchema)
    .query(({ ctx, input }) => mapAppErrors(() => service(ctx, "persona").diff(ctx.actor, input))),
  restore: browserMutation
    .input(restoreSchema)
    .mutation(({ ctx, input }) =>
      mapAppErrors(() => service(ctx, "persona").restore(ctx.actor, input)),
    ),
  erase: browserMutation.input(eraseSchema).mutation(({ ctx }) =>
    mapAppErrors(async () => {
      await service(ctx, "persona").erase(ctx.actor);
      return { erased: true as const };
    }),
  ),
});
