<!-- Use a plain-language Conventional Commit title, for example: fix(db): prevent tenant access to shared writes. Keep the PR focused on one underlying problem. -->

## Summary and problem
<!-- What problem does this solve, and what should happen instead? Link an issue or approved design when relevant. -->

## Change and architecture
<!-- Explain the smallest appropriate solution. List the packages/layers affected and explain any cross-layer dependency. -->

## Risk and rollout
- **Database / migrations:** None / describe the migration and rollout.
- **Tenant isolation / RLS / auth:** None / describe the impact.
- **Integrations / ingestion / background jobs:** None / describe the impact.
- **API or UI behavior:** None / describe the impact.
- **Rollback or operational steps:** None / describe the steps.

## Persona OS invariants
- [ ] Dependency direction and the existing architecture guards remain valid.
- [ ] Tenant-table access follows the established `withTenant` / RLS pattern; shared global tables retain the intended restricted permissions.
- [ ] Custom SQL remains quarantined in `packages/db/src/sql-helpers.ts`.
- [ ] Money and currency calculations preserve integer minor-unit semantics; no floating-point currency arithmetic was introduced.
- [ ] Required JSDoc, comment, formatting, and code conventions are followed.
- [ ] If the database schema changed, a forward migration and matching Drizzle metadata are included.

## Verification evidence
<!-- Give the commands actually run and their outcomes. Do not mark a check as passed if it was not run. -->

| Check | Result / notes |
|---|---|
| Focused regression tests | |
| `pnpm --filter @persona-os/db exec drizzle-kit check` (if schema/migrations changed) | |
| `pnpm typecheck` | |
| `pnpm lint` | |
| `pnpm test` | |
| `pnpm test:rls` (if DB/RLS behavior changed) | |
| `pnpm --filter @persona-os/core test:correlations` (if market pipeline/correlation behavior changed) | |
| `pnpm build` | |
| Checks not run and why | |

## UI evidence
<!-- For UI changes, attach before/after screenshots. Include a short recording when interaction, motion, or timing matters. Do not commit PR-only evidence assets. -->
