---
name: vantage-domain-and-architecture
description: Enforce Vantage monorepo architectural boundaries, web & mobile app project structures (apps/web & apps/mobile), hexagonal domain use-cases in @vantage/core, zero-float MoneyMinor currency math, canonical priority tiers, and zero-any Biome quality gates. Use whenever writing or reviewing code, designing features, refactoring packages, or adding domain logic in the Vantage monorepo.
---
# Vantage Domain and Architecture

Maintain the four-tier unidirectional dependency flow and core domain invariants across the Vantage Turborepo monorepo.

## When to Use

- Adding or modifying business logic, use-cases, or shared contracts in `@vantage/core`, `@vantage/shared`, or `@vantage/platform`
- Creating new packages, refactoring imports, or reviewing architectural boundaries
- Structuring routes, modules, and components in `apps/web` and `apps/mobile`
- Working with monetary amounts (`MoneyMinor`), priority tiers (`P0_CRITICAL` to `P4_NOISE`), or error handling (`AppError` and `parseAppError`)
- Running pre-completion validation gates across the workspace

## Steps

### 1. Enforce the Four-Tier Unidirectional Dependency Flow

Keep imports flowing strictly downward across the four tiers:

1. **Presentation Tier (`apps/web`, `apps/mobile`):** Import only `type AppRouter` and client hooks from `@vantage/api-client`, UI components from `@vantage/ui`, and cross-cutting types/helpers (`MoneyMinor`, `PriorityTier`, `parseAppError`) from `@vantage/shared`. Never import `@vantage/db`, `@vantage/platform`, `@vantage/integrations`, or server secrets into client apps.
2. **Transport Tier (`packages/api`, `apps/server`):** Validate inputs with Zod, resolve authentication and tenant context, call use-cases in `@vantage/core`, and translate domain errors using `mapAppErrors()`. Keep business logic out of routers and HTTP handlers.
3. **Domain Tier (`packages/core`):** Write pure, framework-free domain logic and use-cases. Never import HTTP frameworks (`fastify`) or RPC frameworks (`@trpc/server`) inside `@vantage/core`. Inject external capabilities via typed dependency interfaces (`dependencies.ts`) and throw transport-independent `AppError` primitives from `@vantage/platform`.
4. **Platform & Storage Tier (`packages/platform`, `packages/db`, `packages/auth`, `packages/integrations`, `packages/token`, `packages/ai`, `packages/market`):** Provide concrete database schemas, Upstash Redis SWR caches, sliding-window rate limiters, Nango adapters, token scrubbers, the AI engine, and market source adapters.

`apps/server` is the composition root and the only tier allowed to import `@vantage/ai` and `@vantage/market`; it wires them into the ports core declares (`AiTriagePort`, `AiCalibrationPort`, `ModeBChatPort` in `use-cases/integrations/dependencies.ts`; `MarketAnalyzerPort`, `MarketSourcePort`, `MarketEntityResolverPort` in `use-cases/market/dependencies.ts`) — this is enforced by the architecture guards.

### 2. Enforce Presentation Project Structure (Web & Mobile Parity)

Both `apps/web` and `apps/mobile` follow a symmetric `src/` layout with `@/*` mapped to `./src/*`:

```
apps/{web,mobile}/
├── src/
│   ├── app/                       # File-based screen routes (Next.js App Router / Expo Router)
│   │   ├── (auth)/                #   sign-in, sign-up, onboarding/{workspace,integrations}
│   │   ├── (tabs)/ (web)          #   / feed, /integrations, /workspace, /signals/[id], /settings/*
│   │   └── (app)/ (mobile)        #   NativeTabs group + stack: signal detail, settings/*
│   ├── components/
│   │   └── ui/                    #   Web: `@/components/ui` barrel over `@vantage/ui`
│   │                              #   Mobile: per-primitive NativeWind files (no barrel — Metro
│   │                              #   bundles every re-export a barrel reaches)
│   ├── modules/<feature>/         # ui/views + ui/components + lib/<feature>-actions
│   └── lib/                       # The ONLY place an external package is named
└── tests/ (mobile)                # node --test alias resolver for `@/*`
```

- **External Package Gateway:** feature modules, components and routes never import
  `@vantage/api-client`, `@vantage/auth`, `@vantage/shared`, `@vantage/ui`,
  `@tanstack/react-query` or `expo-secure-store` directly. They import `@/lib/trpc-client`,
  `@/lib/trpc-server` (web only), `@/lib/auth-client`, `@/lib/auth-server` (web only),
  `@/lib/live-query`, `@/lib/shared`, `@/lib/route-guards`, `@/lib/token-storage` (mobile only),
  `@/lib/sign-out` and `@/components/ui`. Nothing under `src/lib` may import from `src/modules`.
  Enforced by `apps/web/test/architecture-gateways.test.ts` and
  `apps/mobile/src/lib/gateway-rule.test.mjs`.
- **One guard table:** `packages/shared/src/routes.ts` exports `ROUTES`, `resolveInitialRoute`,
  `resolveAuthRouteGuard(data, pathname)` and `resolveProtectedRouteGuard(data, pathname?)`;
  both apps re-export it unchanged through `src/lib/shared.ts` and `src/lib/route-guards.ts`.
  With a pathname, `resolveProtectedRouteGuard` exempts the public legal routes
  (`isPublicLegalRoute`): on web each protected page guards itself and the `(tabs)` layout
  stays guard-free so `/settings/terms` and `/settings/privacy` render signed-out; on mobile
  the `(app)` layout skips the redirect for those paths and `settings/index.tsx` re-checks.
  Only the redirect call differs per platform (`redirect()` vs `<Redirect href>`).
  Hrefs are URL paths (`/sign-in`), never route-group segments — Expo strips `(group)` from the
  path, and a NativeTabs screen without a `NativeTabs.Trigger` is unreachable.
- **Lean Route Handlers:** Keep `src/app/` route files minimal; delegate UI rendering and
  interactions to feature views in `src/modules/<feature>/ui/views/`, and side-effecting
  mutations to DI action helpers in `src/modules/<feature>/lib/*` (`runSignIn`,
  `switchActiveWorkspace`, `createAndSwitchWorkspace`).
- **Tri-State Lifecycle Parity:**
  1. *Unauthenticated:* Render `<AuthView />`
  2. *Authenticated without Active Org:* Render `<OnboardingView />`
  3. *Authenticated with Active Org:* Render `<FeedView />` / `<IntegrationsView />`
- **Strict Client-Only Boundary:** Neither app may import `@vantage/db`, `@vantage/platform`, `@vantage/integrations`, or server secrets. All data fetching routes through `@vantage/api-client`.
- **Mobile Environment Locks:** `apps/mobile` strictly uses **NativeWind v4** (Tailwind CSS v3 config; never NativeWind v5) and stores session tokens in `expo-secure-store` (never `AsyncStorage`).

### 3. Use Zero-Floats Currency Math (`MoneyMinor`)

Represent all monetary values using `MoneyMinor` from `@vantage/shared` and `bigint` columns in `@vantage/db`:

- Store amounts as exact integer minor units (`bigint` in cents or paise) paired with an ISO 4217 currency code (for example, `{ amountMinor: 12500000n, currency: "USD" }`).
- Convert upstream decimal strings to `bigint` minor units using deterministic integer string parsing and half-away-from-zero rounding in `@vantage/integrations`.
- Never use JavaScript `number` floating-point math (`float`, `double precision`, or `amount * 100` on unvalidated floats) for currency.
- Serialize `bigint` values safely across transport boundaries using `superjson` or explicit string formatting helpers in read use-cases.

### 4. Standardize Priority Tiers and Domain Errors

- Use the exact 5-tier ordinal priority enum from `@vantage/shared`: `P0_CRITICAL`, `P1_HIGH`, `P2_MEDIUM`, `P3_LOW`, and `P4_NOISE`.
- Throw `AppError` instances inside `@vantage/core` use-cases rather than `TRPCError` or HTTP status codes.
- Translate `AppError` at the transport boundary with `mapAppErrors()` in `@vantage/api` and classify client errors with `parseAppError()` from `@vantage/shared`.

### 5. Run the Mandatory Quality Gate

Before completing any task, run the workspace validation suite from the repository root:

```bash
pnpm test
pnpm typecheck
pnpm lint
```

Ensure zero TypeScript errors, zero failing Vitest suites, and zero Biome errors or warnings.

## Gotchas

- Never use `any`, `as any`, `@ts-ignore`, or `@ts-expect-error`. Parse all external inputs from `unknown` using Zod schemas.
- Do not place database queries or third-party SDK calls directly inside `packages/api/src/routers/*`. Every router procedure must delegate to a use-case in `packages/core`.
- Keep demo signal seeding (`seed-signals.ts`) strictly gated behind empty/demo checks so synthetic signals never mix with real synced tenant data.
