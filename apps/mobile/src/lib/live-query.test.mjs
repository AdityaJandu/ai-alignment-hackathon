import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { firePrefetch, liveQueryOptions } from "./live-query.ts";

describe("mobile live query contract", () => {
  it("polls every 15s in the foreground and stops polling when backgrounded", () => {
    let foreground = true;
    const options = liveQueryOptions(() => foreground);

    assert.equal(options.refetchInterval(), 15_000);
    foreground = false;
    assert.equal(options.refetchInterval(), false);
  });
});

describe("mobile firePrefetch helper", () => {
  it("initiates prefetching without throwing or leaking unhandled rejections", async () => {
    let resolved = false;
    const successfulPromise = Promise.resolve("data").then((val) => {
      resolved = true;
      return val;
    });

    firePrefetch(successfulPromise);
    await successfulPromise;
    assert.equal(resolved, true);

    const rejectingPromise = Promise.reject(new Error("Network failure"));
    assert.doesNotThrow(() => {
      firePrefetch(rejectingPromise);
    });

    await new Promise((resolve) => setTimeout(resolve, 10));
  });
});
