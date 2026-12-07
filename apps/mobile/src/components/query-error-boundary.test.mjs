import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const mobileRoot = new URL("../..", import.meta.url).pathname;

describe("mobile QueryErrorBoundary", () => {
  const boundarySource = readFileSync(
    join(mobileRoot, "src/components/query-error-boundary.tsx"),
    "utf8",
  );

  it("wraps TanStack Query QueryErrorResetBoundary", () => {
    assert.ok(
      boundarySource.includes("QueryErrorResetBoundary"),
      "Must import and wrap QueryErrorResetBoundary",
    );
  });

  it("implements React class error boundary with static getDerivedStateFromError", () => {
    assert.ok(
      boundarySource.includes("static getDerivedStateFromError"),
      "Must implement static getDerivedStateFromError",
    );
  });

  it("invokes TanStack Query reset handler on reset to re-execute useSuspenseQuery", () => {
    assert.ok(
      boundarySource.includes("this.props.onReset?.()"),
      "Reset action must notify QueryErrorResetBoundary",
    );
  });
});
