# @persona-os/api

The tRPC routers validate shared inputs, resolve the actor from the Better Auth session, and delegate to injected core use cases. Dashboard mutations require a browser session, trusted Origin, app request header and per-user quota.

The router exposes `health`, `auth`, `onboarding`, `persona`, `feedback`, `integrations`, `memory` and `evaluation`. In-process callers can supply the same request context. Existing SSR auth callers work without persona services.

Run `pnpm --filter @persona-os/api test` for router contracts and authorization regressions. [Architecture](../../docs/ARCHITECTURE.md)
