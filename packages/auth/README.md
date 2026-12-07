# Authentication

Better Auth stores users, password hashes and sessions in PostgreSQL. Email sign-up and sign-in issue an HttpOnly session cookie with a persistent lifetime. Next.js and Fastify use the same database and signing secret. Configure the browser and API origins explicitly.

Server session resolution checks Better Auth on every request. Next.js memoizes this lookup within an SSR request. The browser tRPC session DTO omits the session token. Older Redis session keys are still invalidated during auth mutations for mixed deployments. MCP uses a separate credential with a distinct format, scopes, lifetime and database verifier.
