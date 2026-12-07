import assert from "node:assert/strict";
import { test } from "node:test";
import { runSignOut } from "./sign-out.ts";

test("sign-out purges caches even when the server revocation rejects", async () => {
  const events = [];

  await assert.rejects(
    () =>
      runSignOut({
        revokeSession: async () => {
          events.push("revoke");
          throw new Error("offline");
        },
        clearToken: async () => {
          events.push("clearToken");
        },
        purgeCaches: () => {
          events.push("purgeCaches");
        },
      }),
    /offline/,
  );

  assert.deepEqual(events, ["revoke", "clearToken", "purgeCaches"]);
});

test("sign-out still purges caches when the token delete rejects, propagating the error", async () => {
  const events = [];

  await assert.rejects(
    () =>
      runSignOut({
        revokeSession: async () => {
          events.push("revoke");
        },
        clearToken: async () => {
          events.push("clearToken");
          throw new Error("Keychain locked");
        },
        purgeCaches: () => {
          events.push("purgeCaches");
        },
      }),
    /Keychain locked/,
  );

  assert.deepEqual(events, ["revoke", "clearToken", "purgeCaches"]);
});

test("a successful sign-out revokes, purges the token, then wipes caches", async () => {
  const events = [];

  await runSignOut({
    revokeSession: async () => {
      events.push("revoke");
    },
    clearToken: async () => {
      events.push("clearToken");
    },
    purgeCaches: () => {
      events.push("purgeCaches");
    },
  });

  assert.deepEqual(events, ["revoke", "clearToken", "purgeCaches"]);
});

test("a cookie session wipes caches with no token to purge", async () => {
  const events = [];

  await runSignOut({
    revokeSession: async () => {
      events.push("revoke");
    },
    purgeCaches: () => {
      events.push("purgeCaches");
    },
  });

  assert.deepEqual(events, ["revoke", "purgeCaches"]);
});
