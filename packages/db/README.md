# Integration persistence

Signal pipeline consumers must import these exact names from `@persona-os/db` or
`@persona-os/db/schema`:

```ts
import {
  integrationConnections,
  ingestionCheckpoints,
  canonicalEntities,
  canonicalDeals,
  canonicalContacts,
  canonicalCommunications,
  canonicalDeliveryItems,
  dealStageHistory,
  signals,
  notificationPreferences,
} from "@persona-os/db";
```

## Fields and mapping

- `integrationConnections`: database-generated UUID `id`, `organizationId`,
  `provider`, required `providerConfigKey` and actual Nango `connectionId`,
  `status`, `accountCurrency` (default `USD`), typed `recordCounts` (zero defaults
  for `entities`, `deals`, `contacts`, `communications`, `deliveryItems`), nullable
  `createdByUserId`, `lastSyncedAt`, `lastError`, `createdAt`, `updatedAt`.
  Provider is one of Salesforce, HubSpot, Gong, Slack, Linear (lowercase enum
  values). Status is `pending`, `connected`, `syncing`, `disconnected`, `error`,
  `invalid_key`, `expired`, or `quota_exhausted`. There is one connection per
  `(organizationId, provider)`. Config key plus connection ID is globally unique
  for webhook routing. Never substitute `provider` for the actual Nango config
  key. No credential columns exist; do not put credentials/provider responses
  in `lastError`. Deleting the creator clears its reference, not the connection.
- `ingestionCheckpoints`: database-generated UUID `id`, `organizationId`, actual
  Nango `connectionId`, `provider`, `model`, nullable opaque `lastCursor`, nullable
  timestamp `lastModifiedAfter`, `updatedAt`. Identity is
  `(organizationId, provider, model)`; the composite FK to connection
  `(organizationId, connectionId)` prevents cross-tenant references.
  Advance checkpoints only after downstream processing succeeds.
- All canonical records: `id`, `organizationId`, `source`, `externalId`,
  `rawHash`, `occurredAt`, typed `uiMetadata`, `createdAt`, `updatedAt`.
  Identity is `(organizationId, source, externalId)`.
- `canonicalEntities`: `name`, `domain`, `industry`, nullable bigint
  `annualRevenueMinor`, `currency`, `ownerId`.
- `canonicalDeals`: `name`, `entityExternalId`, nullable bigint `amountMinor`,
  `currency`, `stageId`, `stageName`, `pipelineId`, fractional `probability`,
  `closeDate`, `isClosed`, `isWon`, `nextStep`, `ownerId`.
- `canonicalContacts`: `entityExternalId`, `firstName`, `lastName`, `email`, `title`.
- `canonicalCommunications`: `kind` is `call`, `channel`, `message`, or
  `reaction_added`. Query columns are `title`, `text`, `channelId`, `userId`,
  `threadTs`, `messageTs`, `crmOpportunityId`, `started`, `durationSeconds`,
  `inferredEntityHint`. Required `payload` is a typed discriminated union that
  preserves the full normalized Gong call metadata, Slack channel, or Slack
  event fields. Add `kind: "call"`/`"channel"` to those contract variants;
  Slack events already have `kind`. JSON call dates (`scheduled`, `started`)
  must be ISO strings. Scalar timestamps use `Date`; Slack microsecond timestamp
  identifiers remain strings. Transcripts are not persisted here.
- `canonicalDeliveryItems`: `kind` is `project`, `milestone`, or `issue`.
  Query columns are `name`, `title`, `projectId`, `state`, `stateName`,
  `stateType`, `targetDate`, `dueDate`, `progress`, `priority`, `isBlocker`,
  `customerDomainOrTag`, `customerTag`. Required typed `payload` preserves all
  normalized project/milestone or issue fields, including lead/team identifiers.
  Add the appropriate `kind`; date-only fields remain `YYYY-MM-DD` strings.
- `dealStageHistory`: canonical common fields **without `updatedAt`**, plus
  `dealExternalId`, `previousStageId`, `stageId`, `stageName`, nullable bigint
  `previousAmountMinor`/`amountMinor`, required `currency`, and nullable timestamp
  `previousCloseDate`/`closeDate`. This export targets
  `canonical_deal_stage_history`; repeated external IDs/stage transitions are
  allowed. It uses external deal references so mutations can arrive before
  deal snapshots. Consumers must insert, not upsert, when stage OR close date
  OR amount changes, including unchanged-stage snapshots.

Payload types explicitly mirror the normalized integrations contracts without
introducing a DB → integrations dependency or lockfile change. Only the
variant-specific fields go into `payload`, not the common canonical envelope.
Money is never JSON: store minor units as PostgreSQL/TypeScript bigint, with
`null` preserved for unknown amounts. Normalizers remain responsible for input
validation; communication content must be tokenized before persistence.

## Isolation, history and migration

The generated migration enables and **forces** tenant RLS on all eight new
tables using `app.current_organization_id` and the existing `app_user` role.
The migration also updates existing tenant policies to that setting.
`setTenantSession` sets both `app.current_organization_id` and legacy
`app.organization_id` transaction-locally for compatibility. History has
only tenant-scoped SELECT/INSERT policies and SELECT/INSERT grants to `app_user`;
its other direct table privileges are revoked. No mutation triggers are installed,
so organization deletion still cascades to history. Privileged maintenance roles
remain responsible for honoring history immutability outside application access.

`rowCount` is exported from `@persona-os/db` as `SQL<number>` (`count(*)::integer`)
for aggregate record counts without importing Drizzle in consumers.

Existing `entities`, `deals`, and physical `deal_stage_history` data are unchanged.
The old history remains exported as `legacyDealStageHistory`, with
`LegacyDealStageHistory`/`NewLegacyDealStageHistory` types. Existing direct imports
from `schema/deals.ts` are unchanged; barrel imports of `dealStageHistory` now
refer to canonical history. There is no automatic backfill from legacy tables.

## Market Hub Persistence & SQL Quarantine

The market schema defines shared external infrastructure and tenant watchlists:
- `globalMarketEntities`: Shared company identities (`ticker`, `cik`, `lei`, `normalizedDomain`, `sourceWatermarks`, `sourceHealth`, `poolCacheVersion`).
- `globalMarketEvents`: Deduplicated public events (`marketEntityId`, `source`, `externalEventId`, `sourceFirstSeenAt`, `publishedAt`, `occurredAt`, `metricScores`, `extractedFacts`).
- `tenantWatchlists`: Tenant-isolated watchlist subscriptions under forced RLS (`organizationId`, `marketEntityId`, `subscribedTopics`, `minPriorityTier`, `status`).
- `disputedEntityMappings`: Tenant-isolated wrong-company permanent suppressions (`organizationId`, `marketEntityId`, `reportedByUserId`).

All custom SQL expressions reside exclusively in `packages/db/src/sql-helpers.ts`:
- `claimDueMarketEntitiesSql`: Claims due entities using `FOR UPDATE SKIP LOCKED` with a 5-minute lease and confirmed-watcher filter.
- `marketEventEffectiveTimestampSql`: Computes `COALESCE(publishedAt, sourceFirstSeenAt, occurredAt, createdAt)` for deterministic event ordering before pagination.

Run `pnpm --filter @persona-os/db test` and `pnpm --filter @persona-os/db typecheck`.
Generate SQL with `pnpm --filter @persona-os/db db:generate`; review and apply only
to a confirmed safe target with `pnpm --filter @persona-os/db migrate`.
