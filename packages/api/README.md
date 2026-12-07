# @persona-os/api

Type-safe tRPC v11 API router and procedures for Persona OS.

## Architecture
- **Six-Rung Procedure Ladder (`init.ts`)**:
  - `publicProcedure`: Unauthenticated endpoints (health, public session, viewer).
  - `protectedProcedure`: Requires a valid user session.
  - `rateLimitedProcedure`: Adds a per-user sliding-window limit.
  - `orgGateProcedure`: Requires an active tenant context.
  - `orgProcedure`: Org context plus a per-organization limit; `adminProcedure` admits only owner and admin roles.
- **Lean Routers**: Routers contain zero business logic; they validate inputs with Zod, unpack context, execute domain use cases wrapped in `mapAppErrors()`, and return typed outputs.
- **Routers**:
  - `auth`: `viewer`, `setActiveOrganization`, `createOrganization`, `session`, `me`.
  - `briefings`: `summary`, `history`.
  - `signals`: `feed`, `byId`, `chat`, `recordFeedback`, `dismiss`, `seedDemo`.
  - `integrations`: `list`, `createSession`, `confirmConnection`, `disconnect`, `syncNow`, `fetchGongTranscript`, `listSyncedRecords`.
  - `market`: `feed`, `eventById`, `watchlist`, `suggestedFromCrm`, `searchEntities`, `watch`, `updatePreferences`, `unwatch`, `reportWrongCompany`, `syncNow`.
  - `presence`: `heartbeat`, `backgrounded`.

## Testing & Quality
```bash
# Run API test suite (router contracts, ladder checks, error mapping)
pnpm --filter @persona-os/api test

# Typecheck router exports
pnpm --filter @persona-os/api typecheck
```
