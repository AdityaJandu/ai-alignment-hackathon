import { extractSessionToken, isTrustedRequestOrigin, toHeaders } from "@persona-os/auth";
import type {
  Actor,
  ConnectionUseCases,
  EvaluationUseCases,
  MemoryUseCases,
  PersonaUseCases,
} from "@persona-os/core";
import { TRPCError } from "@trpc/server";
import type { TRPCContext } from "./context";
import { protectedProcedure, rateLimitedProcedure } from "./init";

export interface PersonaServices {
  persona: PersonaUseCases;
  integrations: ConnectionUseCases;
  evaluation: EvaluationUseCases;
  memory: MemoryUseCases;
}

function browserActor(ctx: TRPCContext): Extract<Actor, { kind: "browser" }> {
  const headers = toHeaders(ctx.headers);
  if (!ctx.auth?.user.id || headers.has("authorization") || !extractSessionToken(headers)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Sign in through the browser to continue." });
  }
  return { kind: "browser", userId: ctx.auth.user.id };
}

export const browserProcedure = protectedProcedure.use(({ ctx, next }) =>
  next({ ctx: { actor: browserActor(ctx) } }),
);

export const browserMutation = rateLimitedProcedure.use(({ ctx, next }) => {
  const actor = browserActor(ctx);
  const headers = toHeaders(ctx.headers);
  const origin = headers.get("origin");
  const approvedOrigin =
    origin && (origin === process.env.NEXT_PUBLIC_APP_URL || isTrustedRequestOrigin(origin));
  if (!approvedOrigin || headers.get("x-persona-request") !== "1") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Open the dashboard to make this change." });
  }
  return next({ ctx: { actor } });
});

export function service<K extends keyof PersonaServices>(
  ctx: TRPCContext,
  name: K,
): PersonaServices[K] {
  const result = ctx.services?.[name];
  if (!result)
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Service unavailable." });
  return result;
}
