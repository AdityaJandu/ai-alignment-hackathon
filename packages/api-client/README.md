# @vantage/api-client

Universal tRPC v11 + TanStack Query v5 client shared between Web (Next.js 16) and Mobile (Expo).

## Exports
- **`@vantage/api-client` (Client-side)**:
  - `trpc`: The TanStack Query proxy client (`createTRPCContext`).
  - `trpcClient`: Direct tRPC client for imperative mutations.
  - `getQueryClient`: Shared TanStack Query client factory with canonical error policies (no retries on 401/403/404).
  - Re-exports `useQuery`, `useSuspenseQuery`, `useMutation`, and TanStack Query hooks.
- **`@vantage/api-client/server` (Server-side)**:
  - `getServerQueryClient`: Request-scoped QueryClient factory for SSR hydration.
  - `createTrpcServerProxy`: SSR query caller that preserves context and cookies.

## Testing
```bash
pnpm --filter @vantage/api-client test
pnpm --filter @vantage/api-client typecheck
```
