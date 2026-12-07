# @persona-os/shared

Universal cross-cutting schemas, contracts, and primitives shared across all Persona OS apps and packages.

## Core Contracts
- **Priority Tiers (`src/contracts/priority.ts`)**: The canonical five-tier classification schema:
  - `P0_CRITICAL`: Immediate executive intervention required.
  - `P1_HIGH`: High-priority risk or major milestone.
  - `P2_MEDIUM`: Tactical operational update.
  - `P3_LOW`: Low-priority background info.
  - `P4_NOISE`: Muted routine chatter.
- **Zero-Float Currency (`src/contracts/currency.ts`)**: `MoneyMinorSchema` storing currency amounts as integer minor units (`bigint`/cents) with ISO 4217 currency codes, strictly rejecting floating-point values.
- **Client Error Parsing (`src/errors/parse-app-error.ts`)**: Shared error parser normalizing network errors, tRPC errors, and AppErrors into user-friendly messages.

## Testing
```bash
pnpm --filter @persona-os/shared test
pnpm --filter @persona-os/shared typecheck
```
