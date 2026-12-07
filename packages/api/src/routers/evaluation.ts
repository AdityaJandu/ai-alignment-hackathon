import { evaluationIdSchema, evaluationImportSchema } from "@persona-os/shared";
import { browserMutation, browserProcedure, service } from "../browser";
import { mapAppErrors } from "../errors";
import { createTRPCRouter } from "../init";

export const evaluationRouter = createTRPCRouter({
  list: browserProcedure.query(({ ctx }) =>
    mapAppErrors(() => service(ctx, "evaluation").list(ctx.actor)),
  ),
  get: browserProcedure
    .input(evaluationIdSchema)
    .query(({ ctx, input }) =>
      mapAppErrors(() => service(ctx, "evaluation").get(ctx.actor, input)),
    ),
  importRun: browserMutation
    .input(evaluationImportSchema)
    .mutation(({ ctx, input }) =>
      mapAppErrors(() => service(ctx, "evaluation").importRun(ctx.actor, input)),
    ),
  remove: browserMutation
    .input(evaluationIdSchema)
    .mutation(({ ctx, input }) =>
      mapAppErrors(() => service(ctx, "evaluation").remove(ctx.actor, input)),
    ),
});
