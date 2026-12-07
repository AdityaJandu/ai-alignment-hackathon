# Persona OS server

Fastify serves `/api/auth/*`, `/trpc/*`, `/health`, and the optional `/mcp` demo endpoint. The composition root wires shared use cases to PostgreSQL, with an independent user-scoped transaction for each write.

## Local development

1. Use Node 24 and the pnpm version pinned in the workspace. Run `pnpm install --frozen-lockfile`.
2. Create a Neon PostgreSQL database (or branch) and copy [the environment template](../../.env.example) to `.env`. Set `DATABASE_URL`, `DIRECT_DATABASE_URL`, and a common high-entropy `BETTER_AUTH_SECRET`. For hardened separate-login setups, optionally run [role provisioning](../../packages/db/scripts/provision-roles.sql) first and set a password for `persona_runtime` outside source control.
3. Run `pnpm db:migrate`, then `pnpm dev`. Open the web app on port 3000. Browser tRPC requests use Next's same-origin rewrite to Fastify. Change `INTERNAL_API_URL` at build time when the API runs elsewhere.
4. Enable `MCP_DEMO_ENABLED` only for the scoped-credential demo. Set `MCP_PUBLIC_URL` to the exact public host and `/mcp` path. Preserve the Host header at the proxy and use HTTPS for remote deployments. [MCP setup](../../docs/MCP_INTEGRATION.md)

Use the pooled PostgreSQL connection for runtime and the direct connection for migrations. The runtime login handles Better Auth and assumes the restricted `app_user` role for owned tables. Migration ownership remains separate. An isolated non-login role owns the single credential verifier function.

Run `pnpm test`, `pnpm typecheck`, `pnpm lint` and `pnpm build`. Use a disposable PostgreSQL database for `pnpm test:rls` and `pnpm --filter @persona-os/server exec vitest run --config vitest.live.config.ts`.
