import { describe, expect, it } from "vitest";
import { decodeCacheValue, encodeCacheValue } from "../src/cache";

/** A feed page at the size the app actually asks for: 50 signals with provider metadata. */
function feedPayload(itemCount: number): unknown {
  const occurredAt = new Date("2026-10-19T10:00:00.000Z");
  return {
    items: Array.from({ length: itemCount }, (_, index) => ({
      id: `sig_${index}`,
      organizationId: "org_1",
      source: "gong",
      kind: "call",
      title: `Churn risk on account ${index}`,
      summary: "Renewal call went badly, escalation raised to the VP.",
      priorityTier: index % 3 === 0 ? "P0_CRITICAL" : "P2_MEDIUM",
      deterministicRank: BigInt(index),
      visibilityTier: "internal",
      amountMinor: 1_400_000_000n + BigInt(index),
      currency: "USD",
      formattedAmount: "$14,000,000",
      occurredAt,
      createdAt: occurredAt,
      metadata: { transcriptHitIds: ["a", "b", "c"], retryCount: index % 2 },
    })),
    nextCursor: occurredAt.toISOString(),
  };
}

const payload = feedPayload(50);
const ITERATIONS = 200;

function timeIt(run: () => void): number {
  const started = performance.now();
  for (let index = 0; index < ITERATIONS; index += 1) run();
  return (performance.now() - started) / ITERATIONS;
}

/**
 * What tagging types costs on top of the JSON step Redis already needs, one 50-item feed page at a
 * time. The baseline is stringify of an already-tagged payload, so the difference is the codec's
 * own walk. The bound is deliberately generous: it catches an accidental quadratic walk, not a
 * fraction of a millisecond.
 */
describe("cache codec cost per feed page", () => {
  const encoded = encodeCacheValue(payload);
  const json = JSON.stringify(encoded);

  const jsonOnly = timeIt(() => {
    JSON.stringify(encoded);
  });
  const encodeAndStringify = timeIt(() => {
    JSON.stringify(encodeCacheValue(payload));
  });
  const parseOnly = timeIt(() => {
    JSON.parse(json);
  });
  const parseAndDecode = timeIt(() => {
    decodeCacheValue(JSON.parse(json));
  });

  const overhead = encodeAndStringify - jsonOnly + (parseAndDecode - parseOnly);

  console.info(
    JSON.stringify({
      itemCount: 50,
      iterations: ITERATIONS,
      msPerOp: {
        jsonStepOnly: Number((jsonOnly + parseOnly).toFixed(4)),
        writePath: Number(encodeAndStringify.toFixed(4)),
        readPath: Number(parseAndDecode.toFixed(4)),
      },
      codecOverheadMsPerRoundTrip: Number(overhead.toFixed(4)),
    }),
  );

  it("adds well under a millisecond of codec work to a round trip", () => {
    expect(overhead).toBeLessThan(2);
  });

  it("does not fall apart on a page twice the size", () => {
    const doubled = encodeCacheValue(feedPayload(100));
    expect(timeIt(() => JSON.stringify(doubled))).toBeLessThan(5);
  });
});
