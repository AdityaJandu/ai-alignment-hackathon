# GitHub repository configuration

## Workflows

- `workflows/ci.yml` runs on pull requests targeting `main`, pushes to `main`, and manual dispatch.
- **Quality gates** runs Drizzle metadata checks, typecheck, lint, workspace tests, production build, and benchmarks.
- **PostgreSQL integration (RLS + correlations)** starts a disposable PostgreSQL 16 service, applies every migration from scratch as a non-superuser owner role, then runs the live RLS and Core correlation/E2E suites.
- The CI workflow intentionally does not reference `DATABASE_URL` or `DIRECT_DATABASE_URL` GitHub secrets. Both are set to the local service in the database job. Do not add staging or production credentials to PR-triggered workflows.

## Required branch checks

After the workflow has completed at least once, configure a ruleset for `main` and require these exact job checks:

1. `Quality gates`
2. `PostgreSQL integration (RLS + correlations)`

Also require pull requests, block force pushes and deletion, and enable conversation resolution. Choose an approval rule compatible with the repository's maintainer setup.

## Secrets and deployments

Keep staging/production database URLs in separate GitHub Environments and scope them to a future deployment or migration workflow only. Use separate least-privilege credentials. This repository configuration does not run migrations against Neon or deploy applications.

## Dependency maintenance

`dependabot.yml` opens weekly grouped update PRs for the pnpm workspace dependencies and GitHub Actions. Review lockfile changes and CI results before merging. Major-version updates remain separate for easier review.

## Assumptions to verify in the repository

- The root `package.json` declares the intended package manager version in `packageManager` so `pnpm/action-setup` installs the correct pnpm release.
- The root scripts `test`, `test:rls`, `typecheck`, `lint`, `build`, and `bench` exist and use the expected local database environment variables where needed.
- `pnpm --filter @persona-os/db migrate` reads `DATABASE_URL` or `DIRECT_DATABASE_URL` and applies migrations with the `neondb_owner` role.
- PostgreSQL 16 matches the production database major version closely enough for integration testing.

Update this file if workflow commands or branch-check names change.
