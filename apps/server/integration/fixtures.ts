import { auth } from "@persona-os/auth";
import { expect } from "vitest";

export async function testUser() {
  const response = await auth.handler(
    new Request("http://localhost:4000/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:4000" },
      body: JSON.stringify({
        email: `${crypto.randomUUID()}@example.test`,
        password: "test-only-passphrase",
        name: "Synthetic User",
      }),
    }),
  );
  expect(response.status).toBe(200);
  const cookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith("better-auth.session_token="))
    ?.split(";")[0];
  if (!cookie) throw new Error("Expected a session cookie");
  const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
  if (!session) throw new Error("Expected a session");
  return { userId: session.user.id, kind: "browser" as const, cookie };
}
