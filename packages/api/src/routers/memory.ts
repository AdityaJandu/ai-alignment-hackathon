import {
  memoryApprovalSchema,
  memoryCorrectionSchema,
  memoryIdSchema,
  memoryProjectSchema,
  memoryProposalSchema,
} from "@persona-os/shared";
import { browserMutation, browserProcedure, service } from "../browser";
import { mapAppErrors } from "../errors";
import { createTRPCRouter } from "../init";

export const memoryRouter = createTRPCRouter({
  list: browserProcedure.query(({ ctx }) =>
    mapAppErrors(() => service(ctx, "memory").list(ctx.actor)),
  ),
  detail: browserProcedure
    .input(memoryIdSchema)
    .query(({ ctx, input }) => mapAppErrors(() => service(ctx, "memory").detail(ctx.actor, input))),
  createProject: browserMutation
    .input(memoryProjectSchema)
    .mutation(({ ctx, input }) =>
      mapAppErrors(() => service(ctx, "memory").createProject(ctx.actor, input)),
    ),
  deleteProject: browserMutation
    .input(memoryIdSchema)
    .mutation(({ ctx, input }) =>
      mapAppErrors(() => service(ctx, "memory").deleteProject(ctx.actor, input)),
    ),
  propose: browserMutation
    .input(memoryProposalSchema)
    .mutation(({ ctx, input }) =>
      mapAppErrors(() => service(ctx, "memory").propose(ctx.actor, input)),
    ),
  approve: browserMutation
    .input(memoryApprovalSchema)
    .mutation(({ ctx, input }) =>
      mapAppErrors(() => service(ctx, "memory").approve(ctx.actor, input)),
    ),
  correct: browserMutation
    .input(memoryCorrectionSchema)
    .mutation(({ ctx, input }) =>
      mapAppErrors(() => service(ctx, "memory").correct(ctx.actor, input)),
    ),
  delete: browserMutation
    .input(memoryIdSchema)
    .mutation(({ ctx, input }) =>
      mapAppErrors(() => service(ctx, "memory").delete(ctx.actor, input)),
    ),
});
