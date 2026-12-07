import { expect, it } from "vitest";
import { createTRPCContext } from "../src/context";
import { createCallerFactory } from "../src/init";
import { appRouter } from "../src/routers";

it("authenticates onboarding before accepting writes and preserves the auth bootstrap", async () => {
  const caller = createCallerFactory(appRouter)(await createTRPCContext({ auth: null }));
  expect(caller.onboarding.status).toBeDefined();
  await expect(caller.onboarding.status()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  await expect(caller.persona.erase({ confirmation: "erase" })).rejects.toMatchObject({
    code: "UNAUTHORIZED",
  });
  await expect(caller.auth.viewer()).resolves.toMatchObject({ user: null });
});
