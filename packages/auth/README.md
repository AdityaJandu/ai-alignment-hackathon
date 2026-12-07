# @persona-os/auth

Authentication engine and multi-tenant session manager for Persona OS, built on Better Auth with PostgreSQL Drizzle adapter and Upstash Redis caching.

## Architecture
- **Better Auth Engine (`src/index.ts`)**: Configures the Drizzle database adapter, email and password authentication, and the `bearer()` plugin for API requests.
- **Universal Session Resolver (`src/session.ts`)**: Server-side `getSession(headers)` extracts tokens from Cookies or `Authorization: Bearer <token>` headers, checks Redis cache first (180s TTL), and only hits the database on cache miss.
- **Client Handshake (`src/client.ts`)**: Direct Better Auth client (`authClient`) strictly reserved for low-level credentials login, sign-up, sign-out, and OAuth. All session observing and workspace mutations run through tRPC (`auth.viewer`).

## Environment Variables
- `BETTER_AUTH_SECRET`: 32+ character random secret used for session cookie encryption. Throws at boot in production if missing.
- `BETTER_AUTH_URL`: Base URL for standalone backend Node/Fastify handlers (default: `http://localhost:4000`). Required in production outside Next.js runtime.
- `NEXT_PUBLIC_APP_URL`: Web application public URL. Used as baseURL under Next.js runtime (default: `http://localhost:3000`). Required in production under Next.js runtime.
- `TRUSTED_ORIGINS` sets the comma-separated list of allowed origins. Localhost and private LAN origins are also allowed in development.
- `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN`: Upstash Redis connection details for session and organization list caching. All Redis operations fail open so cache outages never break authentication.

## Caching & Invalidation
- **Organization List Caching**: `GET /organization/list` responses are cached in Redis per SHA-256-hashed session token with a 60-second TTL (`auth:orgs:<sha256>`).
- **Session Resolution Caching**: Server-side `getSession()` caches resolved user and session records in Redis per SHA-256-hashed session token with a 180-second TTL (`auth:session:<sha256>`).
- **HTTP Interception**: Proxied `auth.handler` automatically purges cache on org writes, credential changes, invitations, user deletions, and single-session sign-out (removing only that session's key).
- **Server Mutation Invalidation**: `invalidateOrgCache()` purges the `auth:orgs:*` Redis prefix, and `invalidateSessionCache(tokenHash?)` purges `auth:session:*` (or a specific session). Server-side `auth.api.*` calls that mutate organizations, memberships, or active sessions must call these invalidators.

## Testing
```bash
pnpm --filter @persona-os/auth test
pnpm --filter @persona-os/auth typecheck
```

