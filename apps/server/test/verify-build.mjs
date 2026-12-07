import assert from "node:assert/strict";

process.env.BETTER_AUTH_SECRET ||= "offline-build-verification-secret-only";
process.env.BETTER_AUTH_URL ||= "http://localhost:4000";
const { buildServer } = await import("../dist/index.js");
const server = await buildServer({ logger: false, mcpResource: null });
try {
  const response = await server.inject("/health");
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().status, "ok");
  const denied = await server.inject("/trpc/onboarding.status");
  assert.equal(denied.statusCode, 401);
  assert.equal(denied.headers["cache-control"], "private, no-store");
  console.log("Verified bundled Fastify and its auth gate by in-process injection.");
} finally {
  await server.close();
}
