import { expect, it } from "vitest";
import { localProvider } from "./provider";
import type { ModelRequest } from "./runner";

const model = { id: "local-eval-model", revision: "2".repeat(64), runtime: "b13045", port: 8011 };
const request: ModelRequest = {
  temperature: 0,
  topP: 1,
  maxTokens: 128,
  seed: 87,
  messages: [
    { role: "system", content: "Synthetic system" },
    { role: "user", content: "Synthetic prompt" },
  ],
};

it("uses the same settings, loopback only, and records usage from a pinned local configuration", async () => {
  const signal = new AbortController().signal;
  const provider = localProvider(model, async (url, init) => {
    expect(url).toBe("http://127.0.0.1:8011/v1/chat/completions");
    expect(init).toMatchObject({
      method: "POST",
      redirect: "error",
      signal,
      headers: { "content-type": "application/json" },
    });
    expect(init?.body).toEqual(
      JSON.stringify({
        model: "local-eval-model",
        messages: request.messages,
        temperature: 0,
        top_p: 1,
        max_tokens: 128,
        seed: 87,
        cache_prompt: false,
      }),
    );
    return Response.json({
      model: "local-eval-model",
      choices: [{ message: { content: "A local answer." } }],
      usage: { prompt_tokens: 123, completion_tokens: 19 },
    });
  });
  expect(provider.model).toEqual({
    kind: "local",
    id: model.id,
    revision: model.revision,
    runtime: model.runtime,
  });
  await expect(provider.generate(request, signal)).resolves.toEqual({
    text: "A local answer.",
    inputTokens: 123,
    outputTokens: 19,
  });
});

it("rejects an unexpected model without preserving response text", async () => {
  const provider = localProvider(model, async () =>
    Response.json({
      model: "different-model",
      choices: [{ message: { content: "Do not attribute this answer." } }],
    }),
  );
  await expect(provider.generate(request, new AbortController().signal)).resolves.toBeNull();
});
