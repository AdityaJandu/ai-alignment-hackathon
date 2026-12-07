---
name: vantage-domain-and-architecture
description: Enforce Persona OS monorepo architectural boundaries, Next.js app structure (apps/web), hexagonal domain use-cases in @persona-os/core, zero-float MoneyMinor currency math, canonical priority tiers, and zero-any Biome quality gates. Use whenever writing or reviewing code, designing features, refactoring packages, or adding domain logic in the Persona OS monorepo.
---
# Persona OS Domain and Architecture

Maintain the four-tier unidirectional dependency flow and core domain invariants across the Persona OS Turborepo monorepo.

## When to Use

- Adding or modifying business logic, use-cases, or shared contracts in `@persona-os/core`, `@persona-os/shared`, or `@persona-os/platform`
- Creating new packages, refactoring imports, or reviewing architectural boundaries
- Structuring routes, modules, and components in `apps/web`
- Working with monetary amounts (`MoneyMinor`), priority tiers (`P0_CRITICAL` to `P4_NOISE`), or error handling (`AppError` and `parseAppError`)
- Running pre-completion validation gates across the workspace

## Steps

### 1. Enforce the Four-Tier Unidirectional Dependency Flow

Keep imports flowing strictly downward across the four tiers:

1. **Presentation Tier (`apps/web`):** Import only `type AppRouter` and client hooks from `@persona-os/api-client`, UI components from `@persona-os/ui`, and cross-cutting types/helpers (`MoneyMinor`, `PriorityTier`, `parseAppError`) from `@persona-os/shared`. Never import `@persona-os/db`, `@persona-os/platform`, `@persona-os/integrations`, or server secrets into client apps.
2. **Transport Tier (`packages/api`, `apps/server`):** Validate inputs with Zod, resolve authentication and tenant context, call use-cases in `@persona-os/core`, and translate domain errors using `mapAppErrors()`. Keep business logic out of routers and HTTP handlers.
3. **Domain Tier (`packages/core`):** Write pure, framework-free domain logic and use-cases. Never import HTTP frameworks (`fastify`) or RPC frameworks (`@trpc/server`) inside `@persona-os/core`. Inject external capabilities via typed dependency interfaces (`dependencies.ts`) and throw transport-independent `AppError` primitives from `@persona-os/platform`.
4. **Platform & Storage Tier (`packages/platform`, `packages/db`, `packages/auth`, `packages/integrations`, `packages/token`, `packages/ai`, `packages/market`):** Provide concrete database schemas, Upstash Redis SWR caches, sliding-window rate limiters, Nango adapters, token scrubbers, the AI engine, and market source adapters.

`apps/server` is the composition root and the only tier allowed to import `@persona-os/ai` and `@persona-os/market`; it wires them into the ports core declares (`AiTriagePort`, `AiCalibrationPort`, `ModeBChatPort` in `use-cases/integrations/dependencies.ts`; `MarketAnalyzerPort`, `MarketSourcePort`, `MarketEntityResolverPort` in `use-cases/market/dependencies.ts`) — this is enforced by the architecture guards.

### 2. Enforce the Web App Structure

The web app uses a `src/` layout with `@/*` mapped to `./src/*`.

- Keep Next.js App Router routes under `apps/web/src/app`.
- Put reusable UI in `src/components/ui` and feature views in `src/modules/<feature>/ui`.
- Import tRPC, auth, query, and shared utilities via the existing `src/lib` gateways. Keep `src/lib` independent of feature modules. The gateway rule is checked by `apps/web/test/architecture-gateways.test.ts`.
- Use the shared route guards in `packages/shared/src/routes.ts` through `src/lib/route-guards.ts`. Use URL paths such as `/sign-in` without route-group segments.
- **Lean Route Handlers:** Keep `src/app/` route files minimal; delegate UI rendering and
  interactions to feature views in `src/modules/<feature>/ui/views/`, and side-effecting
  mutations to DI action helpers in `src/modules/<feature>/lib/*` (`runSignIn`,
  `switchActiveWorkspace`, `createAndSwitchWorkspace`).
- **Tri-State Lifecycle Parity:**
  1. *Unauthenticated:* Render `<AuthView />`
  2. *Authenticated without Active Org:* Render `<OnboardingView />`
  3. *Authenticated with Active Org:* Render `<FeedView />` / `<IntegrationsView />`
- **Strict Client-Only Boundary:** The web app may not import `@persona-os/db`, `@persona-os/platform`, `@persona-os/integrations`, or server secrets. All data fetching routes through `@persona-os/api-client`.

### 3. Use Zero-Floats Currency Math (`MoneyMinor`)

Represent all monetary values using `MoneyMinor` from `@persona-os/shared` and `bigint` columns in `@persona-os/db`:

- Store amounts as exact integer minor units (`bigint` in cents or paise) paired with an ISO 4217 currency code (for example, `{ amountMinor: 12500000n, currency: "USD" }`).
- Convert upstream decimal strings to `bigint` minor units using deterministic integer string parsing and half-away-from-zero rounding in `@persona-os/integrations`.
- Never use JavaScript `number` floating-point math (`float`, `double precision`, or `amount * 100` on unvalidated floats) for currency.
- Serialize `bigint` values safely across transport boundaries using `superjson` or explicit string formatting helpers in read use-cases.

### 4. Standardize Priority Tiers and Domain Errors

- Use the exact 5-tier ordinal priority enum from `@persona-os/shared`: `P0_CRITICAL`, `P1_HIGH`, `P2_MEDIUM`, `P3_LOW`, and `P4_NOISE`.
- Throw `AppError` instances inside `@persona-os/core` use-cases rather than `TRPCError` or HTTP status codes.
- Translate `AppError` at the transport boundary with `mapAppErrors()` in `@persona-os/api` and classify client errors with `parseAppError()` from `@persona-os/shared`.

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
