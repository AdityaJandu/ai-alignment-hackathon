import { connectionIdSchema, issueConnectionSchema } from "@persona-os/shared";
import { browserMutation, browserProcedure, service } from "../browser";
import { mapAppErrors } from "../errors";
import { createTRPCRouter } from "../init";

export const integrationsRouter = createTRPCRouter({
  setup: browserProcedure.query(({ ctx }) =>
    mapAppErrors(() => service(ctx, "integrations").setup(ctx.actor)),
  ),
  list: browserProcedure.query(({ ctx }) =>
    mapAppErrors(() => service(ctx, "integrations").list(ctx.actor)),
  ),
  issue: browserMutation
    .input(issueConnectionSchema)
    .mutation(({ ctx, input }) =>
      mapAppErrors(() => service(ctx, "integrations").issue(ctx.actor, input)),
    ),
  rotate: browserMutation
    .input(connectionIdSchema)
    .mutation(({ ctx, input }) =>
      mapAppErrors(() => service(ctx, "integrations").rotate(ctx.actor, input)),
    ),
  revoke: browserMutation
    .input(connectionIdSchema)
    .mutation(({ ctx, input }) =>
      mapAppErrors(() => service(ctx, "integrations").revoke(ctx.actor, input)),
    ),
});
