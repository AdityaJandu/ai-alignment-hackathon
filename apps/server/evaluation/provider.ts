import { z } from "zod";
import type { ModelProvider } from "./runner";

export const fixtureProvider: ModelProvider = {
  model: { kind: "fixture", id: "deterministic-fixture", revision: "1", runtime: "node" },
  async generate() {
    return { text: "Synthetic fixture response.", inputTokens: null, outputTokens: null };
  },
};

const configuration = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9_.-]{0,79}$/iu),
  revision: z.string().regex(/^[a-f0-9]{64}$/u),
  runtime: z.string().regex(/^b\d+$/u),
  port: z.int().min(1).max(65_535),
});

const completion = z.object({
  model: z.string(),
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
  usage: z
    .object({ prompt_tokens: z.int().nonnegative(), completion_tokens: z.int().nonnegative() })
    .optional(),
});

export function localProvider(
  input: z.input<typeof configuration>,
  fetcher = fetch,
): ModelProvider {
  const config = configuration.safeParse(input);
  if (!config.success)
    throw new Error(
      "Provide a valid --model, --model-sha256, --runtime and --port for --live-local.",
    );
  const { id, revision, runtime, port } = config.data;
  return {
    model: { kind: "local", id, revision, runtime },
    async generate({ messages, temperature, topP, maxTokens, seed }, signal) {
      const response = await fetcher(`http://127.0.0.1:${port}/v1/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: id,
          messages,
          temperature,
          top_p: topP,
          max_tokens: maxTokens,
          seed,
          cache_prompt: false,
        }),
        redirect: "error",
        signal,
      });
      if (!response.ok) throw new Error("Local inference request failed.");
      const result = completion.safeParse(await response.json());
      if (!result.success || result.data.model !== id) return null;
      return {
        text: result.data.choices[0]?.message.content,
        inputTokens: result.data.usage?.prompt_tokens ?? null,
        outputTokens: result.data.usage?.completion_tokens ?? null,
      };
    },
  };
}
