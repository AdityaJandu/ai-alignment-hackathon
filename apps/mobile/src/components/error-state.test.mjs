import assert from "node:assert/strict";
import test from "node:test";
import { parseAppError } from "@vantage/shared";

test("ErrorState data contract parses various error formats correctly", () => {
  const unauthorized = parseAppError({
    data: { code: "UNAUTHORIZED" },
    message: "Session expired",
  });
  assert.equal(unauthorized.code, "UNAUTHORIZED");
  assert.equal(unauthorized.title, "Authentication Required");
  assert.equal(unauthorized.isRetryable, false);

  const rateLimit = parseAppError({ data: { code: "TOO_MANY_REQUESTS" } });
  assert.equal(rateLimit.code, "TOO_MANY_REQUESTS");
  assert.equal(rateLimit.title, "Rate Limit Exceeded");
  assert.equal(rateLimit.isRetryable, true);

  const network = parseAppError(new Error("Network request failed"));
  assert.equal(network.code, "NETWORK_ERROR");
  assert.equal(network.title, "Connection Lost");
  assert.equal(network.isRetryable, true);

  const notFound = parseAppError({ data: { code: "NOT_FOUND" } });
  assert.equal(notFound.code, "NOT_FOUND");
  assert.equal(notFound.isRetryable, false);
});
