import { approveSchema, proposalIdSchema, submitFeedbackSchema } from "@persona-os/shared";
import { browserMutation, browserProcedure, service } from "../browser";
import { mapAppErrors } from "../errors";
import { createTRPCRouter } from "../init";

export const feedbackRouter = createTRPCRouter({
  pending: browserProcedure.query(({ ctx }) =>
    mapAppErrors(() => service(ctx, "persona").proposals(ctx.actor)),
  ),
  submit: browserMutation
    .input(submitFeedbackSchema)
    .mutation(({ ctx, input }) =>
      mapAppErrors(() => service(ctx, "persona").submitFeedback(ctx.actor, input, ctx.abortSignal)),
    ),
  approve: browserMutation
    .input(approveSchema)
    .mutation(({ ctx, input }) =>
      mapAppErrors(() => service(ctx, "persona").approve(ctx.actor, input)),
    ),
  reject: browserMutation
    .input(proposalIdSchema)
    .mutation(({ ctx, input }) =>
      mapAppErrors(() => service(ctx, "persona").reject(ctx.actor, input)),
    ),
});
