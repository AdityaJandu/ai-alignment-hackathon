---
name: vantage-trpc-and-presentation
description: End-to-end tRPC v11 APIs, TanStack Query v5 reactive state management, Fastify transport, SSR hydration, in-process testing, and Next.js 16 web presentation (apps/web). Use when creating/modifying tRPC routers in packages/api, writing procedure bases, testing with createCallerFactory, mapping errors with mapAppErrors(), wiring query/mutation options, prefetching on server, or building UI with shadcn/ui.
---
# Persona OS tRPC, TanStack Query & Universal Presentation Architecture

Comprehensive, single-source-of-truth guide for tRPC v11 APIs, TanStack Query v5 state management, Fastify server transport, Next.js 16 App Router SSR and presentation.

## When to Use

- Adding or modifying tRPC routers, inputs, or procedures in `packages/api/src/routers/`
- Defining procedure security rungs (`publicProcedure`, `protectedProcedure`, `rateLimitedProcedure`, `orgGateProcedure`, `orgProcedure`) in `packages/api/src/init.ts`
- Translating domain use-case errors to protocol errors using `mapAppErrors()` in `packages/api/src/errors.ts`
- Unit and integration testing tRPC procedures with `createCallerFactory` in `packages/api/test/`
- Mounting tRPC on Fastify via `fastifyTRPCPlugin` in `apps/server/src/index.ts`
- Executing server callers (`createServerCaller`, `createServerTrpc`) in `packages/api-client/src/server.ts`
- Querying, mutating, and invalidating server-state in `apps/web`
- Building and styling UI screens using `@persona-os/ui` (`shadcn/ui` + Tailwind v4)

---

## 1. Backend: tRPC v11 Architecture (`packages/api`)

### The Procedure Security Rungs (`packages/api/src/init.ts`)

1. `publicProcedure`: Unauthenticated access (e.g. `health`, public pings).
2. `protectedProcedure`: Authenticated session required (resolved from Better Auth session cookie or `Authorization: Bearer <token>`, cached in Upstash Redis for 180s).
3. `rateLimitedProcedure`: Authenticated user procedure with a 30 req/min per-user sliding-window rate limit keyed on `${userId}:${path}`.
4. `orgGateProcedure`: Authenticated user with an active `organizationId` selected.
5. `orgProcedure`: Default organization procedure (org gated + 120 req/min per-organization sliding-window rate limit keyed on `${organizationId}:${userId}:${path}`).
6. `orgRateLimitedProcedure`: Org-gated mutation procedure consuming both the org limit and a 30 req/min per-user limit.
7. `adminProcedure`: `orgProcedure` plus the admin role check.

### Zero Inline Business Logic in Routers

Procedures in `packages/api/src/routers/*` must strictly:
1. Validate incoming input using Zod.
2. Delegate execution to a pure domain use-case function in `packages/core`.
3. Wrap execution in `mapAppErrors()` to translate domain `AppError` instances into client-safe tRPC errors.

```typescript
// packages/api/src/routers/briefings.ts
import { orgProcedure } from "../init";
import { mapAppErrors } from "../errors";
import { getBriefingSummary } from "@persona-os/core";

export const briefingsRouter = createTRPCRouter({
  summary: orgProcedure.query(async ({ ctx }) =>
    mapAppErrors(() =>
      getBriefingSummary({
        organizationId: ctx.organizationId,
        user: ctx.user,
      }),
    ),
  ),
});
```

NEVER put raw Drizzle queries (`db.select()`) or third-party HTTP calls directly inside routers.

### Domain Error Translation (`packages/api/src/errors.ts`)

Domain use-cases throw framework-agnostic `AppError` instances. `mapAppErrors()` maps them to client-safe `TRPCError` codes:

| Domain `AppErrorKind` | `TRPCError` Code | HTTP Status |
| --- | --- | --- |
| `UNAUTHORIZED` | `UNAUTHORIZED` | 401 |
| `NOT_FOUND` | `NOT_FOUND` | 404 |
| `FORBIDDEN` | `FORBIDDEN` | 403 |
| `CONFLICT` | `CONFLICT` | 409 |
| `INVALID_STATE` | `BAD_REQUEST` | 400 |
| `RATE_LIMITED` | `TOO_MANY_REQUESTS` | 429 |
| `UNAVAILABLE` | `INTERNAL_SERVER_ERROR` | 500 |
| `INTERNAL` | `INTERNAL_SERVER_ERROR` | 500 |

Unknown errors pass through and are automatically masked by tRPC to generic `INTERNAL_SERVER_ERROR`.

### Lossless Serialization via SuperJSON

`packages/api/src/init.ts` configures `superjson` as the transformer. Monetary values are transported as `MoneyMinor` (`{ amountMinor: bigint, currency: string }`) without floating-point inaccuracies. Dates and BigInts serialize losslessly across network boundaries.

### Fastify HTTP Mount (`apps/server`)

The standalone backend mounts tRPC via `fastifyTRPCPlugin` at `/trpc`:
```typescript
import { fastifyTRPCPlugin } from "@trpc/server/adapters/fastify";

await server.register(fastifyTRPCPlugin, {
  prefix: "/trpc",
  trpcOptions: {
    router: appRouter,
    createContext: (opts) => createTRPCContext({ ...opts, integrationDependencies }),
  },
});
```

### In-Process Unit & Integration Testing (`createCallerFactory`)

Never launch HTTP dev servers or mock raw `fetch()` to test tRPC procedures. Test in-process via `createCallerFactory(appRouter)`:

```typescript
import { describe, expect, it } from "vitest";
import { appRouter, createCallerFactory } from "@persona-os/api";

const createCaller = createCallerFactory(appRouter);

describe("tRPC Procedures", () => {
  it("rejects unauthenticated calls to orgProcedure", async () => {
    const caller = createCaller({
      headers: {},
      traceId: "test-trace",
      ip: "127.0.0.1",
      auth: null,
    });

    await expect(caller.briefings.summary()).rejects.toThrow("Unauthorized");
  });

  it("resolves query for valid org context", async () => {
    const caller = createCaller({
      headers: {},
      traceId: "test-trace",
      ip: "127.0.0.1",
      auth: {
        user: { id: "usr_1", email: "ceo@acme.com" },
        session: { id: "ses_1", activeOrganizationId: "org_1" },
      },
    });

    const result = await caller.briefings.summary();
    expect(result).toBeDefined();
  });
});
```

---

## 2. Server Callers & Next.js 16 SSR Prefetching (`packages/api-client/server`)

- **Route Handlers & Server Actions:** Call procedures directly via `createServerCaller(headers)`:
  ```ts
  const caller = await getTrpcCaller();
  const summary = await caller.briefings.summary();
  ```
- **Server Components & SSR Data Fetching:** Use `createServerTrpc(headers)` via `createTRPCOptionsProxy`:
  ```ts
  const queryClient = getQueryClient();
  const trpc = await getTrpcServer();
  await queryClient.query(trpc.signals.feed.queryOptions({ limit: 50 }));
  ```
  `fetchQuery` and `prefetchQuery` are deprecated. Always use `queryClient.query(...)`.

### Canonical Server Component SSR Pattern (Auth Guard + Seeding + Parallel Prefetch)

Every protected Next.js Server Component page or layout follows this pattern:
1. **Cached Auth Check:** Call `getSession()` from `@/lib/auth-server` first (cached in Redis, verified in <2ms, redirects immediately if unauthenticated).
2. **Seed QueryClient Directly:** Seed session into the request-scoped QueryClient with `setQueryData` instead of invoking a redundant server caller query:
   ```ts
   queryClient.setQueryData(trpc.auth.session.queryKey(), {
     user: session.user,
     session: session.session,
   });
   ```
3. **Parallel Data Prefetching:** Prefetch route queries concurrently with `Promise.all` or `Promise.allSettled`:
   ```ts
   await Promise.allSettled([
     queryClient.query(trpc.briefings.summary.queryOptions()),
     queryClient.query(trpc.signals.feed.queryOptions({ limit: 50 })),
   ]);
   ```
4. **Dehydrate for Client Hydration:** Wrap client views in `<HydrationBoundary state={dehydrate(queryClient)}>`.
5. **Zero Waterfall Client Consumption:** Child components consume session and queries with `useSuspenseQuery(...)` with instantaneous synchronous render from the dehydrated cache.

---

## 3. Client State Management & Presentation Stack (`apps/web`)

### TanStack Query v5 Options Factory

Generate type-safe options and invalidation filters via `@trpc/tanstack-react-query`:
- Query Options: `trpc.<router>.<procedure>.queryOptions(input, options)`
- Query Filters: `trpc.<router>.<procedure>.queryFilter(input, filters)`
- Mutation Options: `trpc.<router>.<procedure>.mutationOptions({ onSuccess, onError })`

### The Signature Rendering Boundary Hierarchy & 4-State UI Lifecycle

Always structure the rendering tree in this exact order:
`prefetch -> hydration boundary -> suspense -> errorboundary -> {Component, data}`

Every screen must explicitly handle the 4 states: **loading** (Suspense fallback/skeletons), **error** (`QueryErrorBoundary`), **empty** (designed zero-item view with action), and **content** (cached items + pull-to-refresh).

```tsx
// apps/web/src/app/(tabs)/page.tsx
import { Suspense } from "react";
import { QueryErrorBoundary } from "@/components/query-error-boundary";
import {
  dehydrate,
  getQueryClient,
  getTrpcServer,
  HydrationBoundary,
} from "@/lib/trpc-server";
import { FeedView } from "@/modules/feed/ui/views/feed-view";

export default async function CommandFeedPage() {
  const queryClient = getQueryClient();
  const trpc = await getTrpcServer();

  // 1. Prefetch on server
  await queryClient.query(trpc.signals.feed.queryOptions({ limit: 50 }));

  // 2. HydrationBoundary -> Suspense -> ErrorBoundary -> Component
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <Suspense fallback={<div className="h-64 rounded-2xl bg-muted/40 animate-pulse" />}>
        <ErrorBoundary>
          <FeedView />
        </ErrorBoundary>
      </Suspense>
    </HydrationBoundary>
  );
}
```

### Client Consumption via `useSuspenseQuery`

When queries are prefetched and wrapped in Suspense, consume data with `useSuspenseQuery(...)`. The returned `data` is guaranteed non-null:

```tsx
// Feature code imports the gateway, never the package (see vantage-domain-and-architecture).
import { trpc, useSuspenseQuery } from "@/lib/trpc-client";

export function FeedView() {
  const { data: signals } = useSuspenseQuery(
    trpc.signals.feed.queryOptions({ limit: 50 }),
  );

  return (
    <div>
      {signals.items.map((signal) => (
        <SignalCard key={signal.id} signal={signal} />
      ))}
    </div>
  );
}
```

### Mutation Lifecycle Pattern with `queryFilter()`

Pass `onSuccess` and `onError` directly inside `.mutationOptions({ ... })` and invalidate queries via `.queryFilter()`:

```tsx
import { trpc, useMutation, useQueryClient } from "@/lib/trpc-client";

export function SignalDetailView({ id }: { id: string }) {
  const queryClient = useQueryClient();

  const feedbackMutation = useMutation(
    trpc.signals.recordFeedback.mutationOptions({
      onSuccess: (_, variables) => {
        queryClient.invalidateQueries(trpc.signals.feed.queryFilter());
        queryClient.invalidateQueries(trpc.signals.byId.queryFilter({ id }));
      },
      onError: (err: { message?: string }) => {
        setErrorMsg(err.message || "Failed to record feedback. Please try again.");
      },
    }),
  );
}
```

### Tenant Isolation & Cache Hygiene

On user logout or organization switch in `apps/web`:
- Call `queryClient.clear()` immediately before navigation.
- Guarantees zero cross-tenant data retention in cache.

### Universal Organization & Session Queries via tRPC

Never use bare `useEffect` or raw `authClient.organization.list()` to fetch organizations or session state in client components:
- Use `trpc.auth.viewer.queryOptions()` with `useSuspenseQuery` or `useQuery` — the viewer query returns `user`, `session`, `activeOrg`, and `organizations` together, backend-cached with the org list cache spec and automatically deduplicated on the client by TanStack Query.
- Invalidate via `queryClient.invalidateQueries(trpc.auth.viewer.queryFilter())` on any organization creation, mutation, or activation.

### Approved UI Component Libraries & Styling

- **Web (`apps/web` & `packages/ui`):** Import `shadcn/ui` Base UI + Tailwind v4 components from `@persona-os/ui` (`Card`, `Badge`, `Button`, `Dialog`, `Tabs`, `Skeleton`, `Separator`, `Alert`, `Empty`, `Spinner`, `InputGroup`, `Sidebar`). Always use `cn` from `@persona-os/ui` for conditional classes.

### CLI-First Component Installation Workflow & Guardrails

- **Web (`packages/ui`):** Install individual official primitives using `pnpm dlx shadcn@latest add <component> -c packages/ui --dry-run` then apply with `-c packages/ui -y`.
  - Never run blanket `add --all --overwrite`. Always inspect diffs per component before accepting file overwrites.
  - **CSS & Dependency Guardrail:** Never overwrite `packages/ui/src/styles/globals.css` (which contains our Base UI `@theme` inline definitions and semantic token contract) or modify pinned dependency versions in `package.json`.
  - Convert any generated `@/...` alias imports to relative paths (e.g. `../../lib/utils` or `./button`) so `@persona-os/ui` primitives resolve cleanly across monorepo consumers.
  - Re-export newly added primitives from `packages/ui/src/index.ts`.

### Surface and Block Composition

1. **Surface Law:**
   - Any visual container or box that renders a border, background color, shadow, or grouped padding is a *surface*.
   - **Web (`apps/web` & `packages/ui`):** Surfaces MUST be composed from official primitives in `@persona-os/ui` (`Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardAction`, `CardContent`, `CardFooter`, `Alert`, `AlertTitle`, `AlertDescription`, `Empty`, `EmptyHeader`, `EmptyMedia`, `EmptyTitle`, `EmptyDescription`, `EmptyContent`, `Badge`, `Button`, `InputGroup`, `Separator`, `Tabs`, `TabsList`, `TabsTrigger`). Raw `div`s, `span`s, or `p`s styled with borders, backgrounds, or custom padding as pseudo-cards, pills, alert banners, or button filters are strictly forbidden.

2. **Form Law:**
   - Web forms MUST follow the official shadcn Field composition hierarchy: `FieldGroup -> Field -> FieldLabel + Input / InputGroup + FieldDescription / FieldError`.
   - Text inputs with icons MUST use `InputGroup` (`InputGroup -> InputGroupAddon -> Icon` + `Input`). Hand-rolled `relative` wrapper `div`s with absolute-positioned icon spans are forbidden.

3. **Loading Skeleton Law:**
   - Loading skeletons MUST mirror the exact structure of the target screen, structured using `Card`, `CardHeader`, `CardContent` with `Skeleton` primitives, never bare uncontained arbitrary skeleton boxes.

4. **Layout Divider Law:**
   - Section dividers and horizontal rules MUST use `<Separator />`, never raw `border-b` / `border-t` utility classes on parent or adjacent containers.

---

## Gotchas

- **Client Bundle Isolation:** Never import runtime code from `@persona-os/api` or `@persona-os/db` in client components; import only types and client proxies via `@persona-os/api-client` — and reach that package only through `apps/web/src/lib/trpc-client.ts`.
- **Route paths:** Import the shared route table and guards from the gateways in `apps/web/src/lib`.
- **Zero Raw Fetch:** Never execute direct `fetch()` or `axios` calls to Persona OS backend endpoints; all communication must go through `@persona-os/api-client`.
