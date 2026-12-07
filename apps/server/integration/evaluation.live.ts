import { expect, it } from "vitest";
import { runEvaluation } from "../evaluation/runner";
import { createServices } from "../src/persona/services";
import { testUser } from "./fixtures";

it("imports a runner-produced manifest only for its owner and cascades its deletion", async () => {
  const services = createServices(null);
  const [owner, other] = await Promise.all([testUser(), testUser()]);
  for (const actor of [owner, other]) {
    await services.persona.complete(actor, {
      commandId: "initial-version",
      preferences: { global: {}, coding: {} },
      learning: false,
    });
  }

  const { manifest } = await runEvaluation({
    provider: {
      model: { kind: "fixture", id: "test", revision: "v1", runtime: "ci" },
      generate: async () => ({
        text: "A synthetic answer.",
        inputTokens: null,
        outputTokens: null,
      }),
    },
    suite: "smoke",
    repetitions: 1,
    seed: 1,
    code: { commit: "fixture", dirty: false },
  });
  const result = await services.evaluation.importRun(owner, { manifest: JSON.stringify(manifest) });
  expect(result).toMatchObject({ runId: manifest.runId, status: "partial" });
  expect(await services.evaluation.list(owner)).toMatchObject([{ runId: manifest.runId }]);
  await expect(services.evaluation.get(other, { runId: manifest.runId })).rejects.toMatchObject({
    kind: "NOT_FOUND",
  });
  await services.persona.erase(owner);
  expect(await services.evaluation.list(owner)).toEqual([]);
});
