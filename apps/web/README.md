# @persona-os/web

The Next.js dashboard offers Better Auth sign-in and sign-up, optional persona onboarding, version history and restore, browser review of feedback, MCP connection management, approved memory and an evaluation lab for synthetic run manifests.

Browser requests go through the same-origin `/trpc` rewrite. TanStack Query holds dashboard state in memory. Sign-out and profile erasure clear affected entries. New MCP credentials stay in the issuing view until it closes.

For local development, Next.js reads the workspace root `.env` as a fallback for values such as `DATABASE_URL`. Shell variables and app-local env files take precedence. Restart Next.js after changing the root file.

Run `pnpm --filter @persona-os/web test` for component coverage and `pnpm build` for the production bundle. See [local setup](../server/README.md) and [the architecture](../../docs/ARCHITECTURE.md).
