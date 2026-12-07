# @persona-os/db

This package owns the Better Auth mapping, Drizzle migrations and Neon PostgreSQL adapters (`drizzle-orm/neon-serverless` for runtime pools and `drizzle-orm/neon-http` for migrations) for personas, feedback, MCP connections, memory and synthetic evaluation results.

Run `pnpm db:migrate` against Neon (`DIRECT_DATABASE_URL`, falling back to `DATABASE_URL_UNPOOLED` or `DATABASE_URL`). The initial migration creates the `app_user` and `persona_credential_reader` NOLOGIN roles automatically and grants `persona_runtime` privileges when that login has been provisioned. The runtime assumes `app_user` within an owned transaction. Its transaction-local actor controls forced row-level security. Context reads use a read-only repeatable snapshot. Writes share an owner lock so profile erasure, approval, edits and memory updates serialize.

`pnpm test:rls` runs unit and live integration checks against a disposable migrated Neon database (`DATABASE_URL` and `DIRECT_DATABASE_URL`). [Database setup](../../apps/server/README.md) · [Data model](../../docs/DATA_MODEL.md)
