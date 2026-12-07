import assert from "node:assert/strict";
import test from "node:test";
import { getSessionToken, setSessionToken, setStorageBackend } from "./token-storage.ts";

function createMockBackend(initialStore = {}) {
  const store = new Map(Object.entries(initialStore));
  const calls = {
    get: [],
    set: [],
    delete: [],
  };

  return {
    store,
    calls,
    backend: {
      WHEN_UNLOCKED_THIS_DEVICE_ONLY: 2,
      getItemAsync: async (key) => {
        calls.get.push(key);
        return store.get(key) ?? null;
      },
      setItemAsync: async (key, value, options) => {
        calls.set.push({ key, value, options });
        store.set(key, value);
      },
      deleteItemAsync: async (key) => {
        calls.delete.push(key);
        store.delete(key);
      },
    },
  };
}

test("setSessionToken persists token with hardware device-only keychain accessibility", async () => {
  const { backend, calls } = createMockBackend();
  setStorageBackend(backend);

  await setSessionToken("jwt-exec-token-xyz");

  assert.equal(calls.set.length, 1);
  assert.equal(calls.set[0].key, "vantage_session_token");
  assert.equal(calls.set[0].value, "jwt-exec-token-xyz");
  assert.equal(calls.set[0].options?.keychainAccessible, 2);

  const token = await getSessionToken();
  assert.equal(token, "jwt-exec-token-xyz");
});

test("exposes no session snapshot cache, so routing cannot be decided from stored data", async () => {
  const storage = await import("./token-storage.ts");

  assert.equal(storage.getCachedSessionSnapshot, undefined);
  assert.equal(storage.setCachedSessionSnapshot, undefined);
});

test("setSessionToken(null) deletes only the current token key", async () => {
  const { backend, calls } = createMockBackend({
    vantage_session_token: "existing-token",
  });
  setStorageBackend(backend);

  await setSessionToken(null);

  assert.deepEqual(calls.delete, ["vantage_session_token"]);
  assert.equal(await getSessionToken(), null);
});

function createFailingDeleteBackend(failures) {
  let attempts = 0;
  return {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 2,
    getItemAsync: async () => "stale-token",
    setItemAsync: async () => {},
    deleteItemAsync: async (key) => {
      attempts += 1;
      if (attempts <= failures) throw new Error("Keychain locked");
      return key;
    },
    attempts: () => attempts,
  };
}

test("a transient delete failure is retried once and then resolves", async () => {
  const backend = createFailingDeleteBackend(1);
  setStorageBackend(backend);

  await setSessionToken(null);

  assert.equal(backend.attempts(), 2);
  assert.equal(await getSessionToken(), null);
});

test("a twice-failed delete warns, rejects, and still clears the in-memory token", async () => {
  const backend = createFailingDeleteBackend(2);
  setStorageBackend(backend);
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args);

  try {
    await assert.rejects(() => setSessionToken(null), /Keychain locked/);
  } finally {
    console.warn = originalWarn;
  }

  assert.equal(backend.attempts(), 2);
  assert.ok(warnings.length > 0, "a warning must be logged");
  // Memory cache stays cleared even though the disk copy may persist.
  assert.equal(await getSessionToken(), null);
});
