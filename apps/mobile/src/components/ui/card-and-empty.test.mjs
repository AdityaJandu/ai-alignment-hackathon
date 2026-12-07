import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const cardSrc = readFileSync(new URL("./card.tsx", import.meta.url), "utf8");
const emptySrc = readFileSync(new URL("./empty.tsx", import.meta.url), "utf8");
const spinnerSrc = readFileSync(new URL("./spinner.tsx", import.meta.url), "utf8");

test("mobile Card supports size prop and exports CardAction", () => {
  assert.ok(cardSrc.includes('size?: "default" | "sm"'));
  assert.ok(cardSrc.includes("function CardAction("));
  assert.ok(cardSrc.includes("export { Card, CardAction"));
});

test("mobile Empty primitive exports standard slots", () => {
  assert.ok(emptySrc.includes("function Empty("));
  assert.ok(emptySrc.includes("function EmptyHeader("));
  assert.ok(emptySrc.includes("function EmptyMedia("));
  assert.ok(emptySrc.includes("function EmptyTitle("));
  assert.ok(emptySrc.includes("function EmptyDescription("));
  assert.ok(emptySrc.includes("function EmptyContent("));
  assert.ok(
    emptySrc.includes(
      "export { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle }",
    ),
  );
});

test("mobile Spinner preserves native ActivityIndicator size and NativeWind interop", () => {
  assert.ok(spinnerSrc.includes("cssInterop(ActivityIndicator"));
  assert.ok(spinnerSrc.includes("cssInterop(RefreshControl"));
  assert.ok(spinnerSrc.includes("export interface SpinnerProps extends ActivityIndicatorProps"));
  assert.ok(spinnerSrc.includes('size = "small"'));
  assert.ok(spinnerSrc.includes("export { ActivityIndicator }"));
  assert.ok(spinnerSrc.includes("export function Spinner"));
});

