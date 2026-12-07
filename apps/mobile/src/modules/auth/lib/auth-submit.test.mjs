import assert from "node:assert/strict";
import test from "node:test";
import { runSignIn, runSignUp } from "./auth-submit.ts";

function createDeps({ token = "jwt-token", viewer } = {}) {
  const events = [];
  return {
    events,
    deps: {
      submit: async (input) => {
        events.push(["submit", input]);
        return token === null
          ? { data: null, error: { message: "Invalid credentials" } }
          : { data: { token }, error: null };
      },
      setSessionToken: async (value) => {
        events.push(["token", value]);
      },
      queryClient: {
        cancelQueries: async () => {
          events.push(["cancel"]);
        },
        clear: () => {
          events.push(["clear"]);
        },
      },
      getSession: async () => {
        events.push(["session"]);
        return viewer !== undefined ? viewer : { user: { id: "user-1" } };
      },
    },
  };
}

test("sign-in routes to home when authenticated", async () => {
  const { deps, events } = createDeps({
    viewer: { user: { id: "user-1" } },
  });

  const outcome = await runSignIn({ email: "ceo@acme.com", password: "hunter2" }, deps);

  assert.deepEqual(outcome, { ok: true, route: "/" });
  // Token store and cache purge must complete before the session read that decides routing.
  assert.deepEqual(
    events.map((e) => e[0]),
    ["submit", "token", "cancel", "clear", "session"],
  );
  assert.equal(events[1][1], "jwt-token");
});

test("sign-in routes to sign-in when viewer has no session", async () => {
  const { deps } = createDeps({ viewer: null });
  assert.deepEqual(await runSignIn({ email: "a@b.c", password: "x" }, deps), {
    ok: true,
    route: "/sign-in",
  });
});

test("sign-in surfaces the server error message and never touches token or cache", async () => {
  const { deps, events } = createDeps({ token: null });

  const outcome = await runSignIn({ email: "ceo@acme.com", password: "wrong" }, deps);

  assert.deepEqual(outcome, { ok: false, error: "Invalid credentials" });
  assert.deepEqual(
    events.map((e) => e[0]),
    ["submit"],
  );
});

test("sign-in surfaces thrown network errors as messages", async () => {
  const { deps } = createDeps();
  deps.submit = async () => {
    throw new Error("fetch failed");
  };

  assert.deepEqual(await runSignIn({ email: "a@b.c", password: "x" }, deps), {
    ok: false,
    error: "fetch failed",
  });
});

test("sign-up persists the token, invalidates, and routes to home", async () => {
  const { deps, events } = createDeps();

  const outcome = await runSignUp({ email: "new@acme.com", password: "hunter2" }, deps);

  assert.deepEqual(outcome, { ok: true, route: "/" });
  assert.deepEqual(
    events.map((e) => e[0]),
    ["submit", "token", "cancel", "clear"],
  );
});

test("sign-up surfaces the server error message with its own fallback", async () => {
  const deps = {
    ...createDeps().deps,
    submit: async () => ({ data: null, error: {} }),
  };

  assert.deepEqual(await runSignUp({ email: "a@b.c", password: "x" }, deps), {
    ok: false,
    error: "Could not create account",
  });
});
