# @persona-os/platform

Distributed infrastructure, caching, rate limiting, and application error primitives powered by Upstash Redis.

## Modules
- **Cache (`src/cache.ts`)**:
  - `getCachedData` / `setCachedData`: Basic key-value cache with automatic Date and BigInt serialization.
  - `getWithSWR`: Stale-While-Revalidate caching engine returning stale cached data instantly while refreshing in the background.
  - `invalidateCacheGroup`: Cursor-based SCAN and wildcard group invalidation (e.g., `integrations:org_123*`).
- **Rate Limiting (`src/rate-limit.ts`)**: Upstash sliding-window limiters for Auth (`rl:auth`), Organization API (`rl:org`), General tRPC (`rl:trpc`), and AI Generation (`rl:ai`).
- **Domain Errors (`src/errors.ts`)**: `AppError` class and `isAppError` type guard with standard factory methods (`badRequest`, `unauthorized`, `notFound`, `forbidden`, `conflict`, `rateLimited`, `unavailable`, `internal`).

## Testing
```bash
pnpm --filter @persona-os/platform test
pnpm --filter @persona-os/platform typecheck
```
