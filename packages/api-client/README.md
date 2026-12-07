# @persona-os/api-client

tRPC v11 and TanStack Query v5 client for the Next.js app.

## Exports
- **`@persona-os/api-client` (Client-side)**:
  - `trpc`: The TanStack Query proxy client (`createTRPCContext`).
  - `trpcClient`: Direct tRPC client for imperative mutations.
  - `getQueryClient`: Shared TanStack Query client factory with canonical error policies (no retries on 401/403/404).
  - Re-exports `useQuery`, `useSuspenseQuery`, `useMutation`, and TanStack Query hooks.
- **`@persona-os/api-client/server` (Server-side)**:
  - `getServerQueryClient`: Request-scoped QueryClient factory for SSR hydration.
  - `createTrpcServerProxy`: SSR query caller that preserves context and cookies.

## Testing
```bash
pnpm --filter @persona-os/api-client test
pnpm --filter @persona-os/api-client typecheck
```
