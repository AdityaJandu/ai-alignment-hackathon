import assert from "node:assert/strict";
import test from "node:test";
import { isOfflineSessionFailure } from "./offline.ts";

const networkFailure = Object.assign(new Error("Network request failed"), {
  data: {},
});

const unauthorizedFailure = Object.assign(new Error("Unauthorized"), {
  data: { code: "UNAUTHORIZED" },
});

const forbiddenFailure = Object.assign(new Error("Forbidden"), {
  data: { code: "FORBIDDEN" },
});

test("a network failure with a bearer token held offers the offline screen", () => {
  assert.equal(isOfflineSessionFailure(networkFailure, true), true);
});

test("a definitive 401 is not offline, and must not be dressed up as a retryable connection loss", () => {
  assert.equal(isOfflineSessionFailure(unauthorizedFailure, true), false);
  assert.equal(isOfflineSessionFailure(forbiddenFailure, true), false);
});

test("a network failure with no token held is not the offline screen", () => {
  assert.equal(isOfflineSessionFailure(networkFailure, false), false);
});
