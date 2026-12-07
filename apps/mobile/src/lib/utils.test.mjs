import assert from "node:assert/strict";
import test from "node:test";
import { cn } from "./utils.ts";

test("cn merges basic class names", () => {
  assert.equal(cn("font-bold", "text-white"), "font-bold text-white");
});

test("cn strips falsy and conditional values cleanly", () => {
  assert.equal(cn("base", false && "hidden", null, undefined, 0, "active"), "base active");
});

test("cn resolves tailwind-merge conflicts with last-wins precedence", () => {
  assert.equal(cn("p-4", "p-2"), "p-2");
  assert.equal(cn("bg-red-500", "bg-blue-500"), "bg-blue-500");
  assert.equal(cn("text-sm", "text-lg"), "text-lg");
});

test("cn handles array and object syntax properly", () => {
  const result = cn(["flex", "items-center"], {
    "opacity-50": true,
    "opacity-100": false,
  });
  assert.equal(result, "flex items-center opacity-50");
});
