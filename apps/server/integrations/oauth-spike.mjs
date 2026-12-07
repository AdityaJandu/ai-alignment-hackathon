import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { cimd } from "@better-auth/cimd";
import { mcp, requireMcpAuth } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { getSchema } from "better-auth/db";
import { bearer, jwt } from "better-auth/plugins";

const origin = "http://localhost:4000";
const resource = `${origin}/mcp`;
const clientId = "https://client.example.test/persona-client.json";
const redirectUri = "http://127.0.0.1:12787/callback";
const scopes = ["persona:read", "feedback:submit"];
const fetches = [];

const options = {
  baseURL: origin,
  secret: "disposable-oauth-spike-only-32-bytes",
  emailAndPassword: { enabled: true },
  plugins: [
    bearer(),
    jwt(),
    mcp({ loginPage: "/login", consentPage: "/consent", resource, scopes }),
    cimd({
      metadataProfile: "mcp-2026-07-28",
      async fetchClientMetadataResource(input) {
        const uri = typeof input === "string" || input instanceof URL ? String(input) : input.url;
        fetches.push(uri);
        if (uri !== clientId) throw new Error("Unexpected metadata URL");
        return Response.json({
          client_id: clientId,
          client_name: "Synthetic MCP client",
          redirect_uris: [redirectUri],
          token_endpoint_auth_method: "none",
          grant_types: ["authorization_code"],
          response_types: ["code"],
          scope: scopes.join(" "),
        });
      },
    }),
  ],
};
const schema = getSchema(options);
const data = Object.fromEntries(Object.keys(schema).map((key) => [key, []]));
const auth = betterAuth({ ...options, database: memoryAdapter(data) });
const send = (path, { body, cookie, method = body ? "POST" : "GET" } = {}) =>
  auth.handler(
    new Request(`${origin}/api/auth${path}`, {
      method,
      headers: {
        origin,
        ...(body
          ? {
              "content-type":
                body instanceof URLSearchParams
                  ? "application/x-www-form-urlencoded"
                  : "application/json",
            }
          : {}),
        ...(cookie ? { cookie } : {}),
      },
      ...(body ? { body: body instanceof URLSearchParams ? body : JSON.stringify(body) } : {}),
    }),
  );

const login = await send("/sign-up/email", {
  body: {
    email: "spike@example.test",
    password: "synthetic-only-passphrase",
    name: "Spike fixture",
  },
});
assert.equal(login.status, 200);
const cookie = login.headers
  .getSetCookie()
  .find((item) => item.startsWith("better-auth.session_token="))
  .split(";")[0];
assert.equal(
  (await (await send("/get-session", { cookie })).json()).user.email,
  "spike@example.test",
);

const endpoint = requireMcpAuth(auth, async () => Response.json({ ok: true }), {
  resource,
  requiredScopes: [scopes[0]],
});
const unauthenticated = await endpoint(new Request(resource));
assert.equal(unauthenticated.status, 401);
const metadataUrl = /resource_metadata="([^"]+)"/.exec(
  unauthenticated.headers.get("www-authenticate"),
)?.[1];
assert.ok(metadataUrl);
console.log("Protect-resource challenge", new URL(metadataUrl).pathname);
const metadata = await auth.handler(new Request(metadataUrl));
assert.equal(metadata.status, 200);
assert.equal((await metadata.json()).resource, resource);

const verifier = randomBytes(32).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");
const params = new URLSearchParams({
  response_type: "code",
  client_id: clientId,
  redirect_uri: redirectUri,
  code_challenge: challenge,
  code_challenge_method: "S256",
  scope: scopes[0],
  resource,
  state: "synthetic-client-state",
});
const authorize = (changes = {}) =>
  send(`/oauth2/authorize?${new URLSearchParams({ ...Object.fromEntries(params), ...changes })}`, {
    cookie,
  });
const rejectedRedirect = await authorize({ redirect_uri: "http://127.0.0.1:12787/other" });
assert.ok(rejectedRedirect.status >= 300);
assert.equal(rejectedRedirect.headers.get("location")?.includes("/other"), false);
const request = await authorize();
const location = new URL(request.headers.get("location") ?? origin, origin);
assert.equal(location.pathname, "/consent");
const consent = await send("/oauth2/consent", {
  cookie,
  body: { accept: true, oauth_query: location.search.slice(1) },
});
assert.equal(consent.status, 200);
const consentResult = await consent.json();
const callback = new URL(consentResult.url, origin);
assert.equal(callback.origin + callback.pathname, redirectUri);
assert.equal(callback.searchParams.get("state"), "synthetic-client-state");
const code = callback.searchParams.get("code");
assert.ok(code);
const exchange = (verifierValue) =>
  send("/oauth2/token", {
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      redirect_uri: redirectUri,
      code,
      code_verifier: verifierValue,
      resource,
    }),
  });
assert.equal((await exchange(randomBytes(32).toString("base64url"))).status, 400);
const token = await exchange(verifier);
assert.equal(token.status, 200);
const payload = await token.json();

async function call(resourceHandler, value = payload.access_token) {
  return resourceHandler(new Request(resource, { headers: { authorization: `Bearer ${value}` } }));
}
assert.equal((await call(endpoint)).status, 200);
assert.equal(
  (
    await call(
      requireMcpAuth(auth, async () => Response.json({ ok: true }), {
        resource,
        requiredScopes: [scopes[1]],
      }),
    )
  ).status,
  403,
);
assert.equal(
  (
    await call(
      requireMcpAuth(auth, async () => Response.json({ ok: true }), {
        resource: `${origin}/other`,
        requiredScopes: [scopes[0]],
      }),
    )
  ).status,
  401,
);
const revocation = await send("/oauth2/revoke", {
  body: new URLSearchParams({
    client_id: clientId,
    token: payload.access_token,
    token_type_hint: "access_token",
  }),
});
assert.equal(revocation.status, 400);
assert.equal((await revocation.json()).error, "unsupported_token_type");
assert.equal((await call(endpoint)).status, 200);
console.log("Observed self-contained JWT remains valid after the revoke endpoint rejects it");
assert.equal((await send("/sign-out", { cookie, body: {} })).status, 200);
assert.equal(await (await send("/get-session", { cookie })).json(), null);
assert.deepEqual(fetches, [clientId]);
console.log(
  "Auth schema",
  Object.fromEntries(
    Object.entries(schema).map(([key, fields]) => [key, Object.keys(fields.fields)]),
  ),
);
