# @persona-os/web

Executive web dashboard for Persona OS, built with Next.js 16 (App Router, React 19, Turbopack).

## Features
- **Command Feed (`/`)**: Live prioritized signal feed (`P0_CRITICAL` through `P4_NOISE`) with tier filtering, one-click dismiss, and signal feedback.
- **Morning Executive Briefing**: Daily headline digest with executive summary and key metrics.
- **Integrations Hub (`/settings/integrations`)**: Real-time SaaS connection status (Salesforce, HubSpot, Gong, Slack, Linear) and hosted OAuth flows.
- **Workspace Switcher (`/settings/workspace`)**: Multi-tenant workspace management and switching via `auth.setActiveOrganization` and `auth.createOrganization`.
- **RSC Hydration**: Server-side prefetching via `@persona-os/api-client` directly into TanStack Query hydration boundaries for zero-flicker page loads.

## UI Architecture
Built with shadcn/ui Base UI primitives (`@base-ui/react`) and Tailwind CSS v4 with semantic CSS variables. Application screens are organized into modular feature views (`src/modules/{auth,onboarding,feed,signals,integrations,workspace}`), leaving route files in `src/app` as thin layout and prefetch shells. Complete architectural details are documented in [docs/UI_ARCHITECTURE.md](../../docs/UI_ARCHITECTURE.md).

## Development
```bash
# Start development server on http://localhost:3000
pnpm dev:web

# Run tests
pnpm --filter @persona-os/web test

# Typecheck and build
pnpm --filter @persona-os/web build
```
