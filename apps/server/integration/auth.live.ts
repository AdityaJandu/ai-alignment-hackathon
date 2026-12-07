import { auth } from "@persona-os/auth";
import { db, eq, schemas } from "@persona-os/db";
import { expect, it } from "vitest";

const origin = "http://localhost:4000";

function request(path: string, body?: object, cookie?: string) {
  const headers = new Headers({ origin });
  if (body) headers.set("content-type", "application/json");
  if (cookie) headers.set("cookie", cookie);
  return auth.handler(
    new Request(`${origin}/api/auth/${path}`, {
      method: body ? "POST" : "GET",
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
  );
}

function sessionCookie(response: Response) {
  const cookie = response.headers
    .getSetCookie()
    .find((item) => item.startsWith("better-auth.session_token="));
  expect(cookie).toContain("Max-Age=");
  expect(cookie).toContain("HttpOnly");
  return cookie?.split(";")[0];
}

it("persists sign-up and returning login, expires sessions, and revokes sign-out", async () => {
  const credentials = {
    email: `${crypto.randomUUID()}@example.test`,
    password: "test-passphrase-only",
  };
  const signup = await request("sign-up/email", { ...credentials, name: "Sample User" });
  expect(signup.status).toBe(200);
  const first = sessionCookie(signup);
  expect(await (await request("get-session", undefined, first)).json()).toMatchObject({
    user: { email: credentials.email },
  });

  const login = await request("sign-in/email", credentials);
  expect(login.status).toBe(200);
  const second = sessionCookie(login);
  expect(second).not.toBe(first);
  const result: unknown = await (await request("get-session", undefined, second)).json();
  expect(result).toMatchObject({ user: { email: credentials.email } });
  const [user] = await db
    .select()
    .from(schemas.user)
    .where(eq(schemas.user.email, credentials.email));
  if (!user) throw new Error("Expected persisted user");
  await db
    .update(schemas.session)
    .set({ expiresAt: new Date(0) })
    .where(eq(schemas.session.userId, user.id));
  expect(await (await request("get-session", undefined, second)).json()).toBeNull();

  const third = sessionCookie(await request("sign-in/email", credentials));
  expect((await request("sign-out", {}, third)).status).toBe(200);
  expect(await (await request("get-session", undefined, third)).json()).toBeNull();
});
