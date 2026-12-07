# Persona OS data model

## Identity and migration order

Better Auth owns identity. A persona belongs to a single Better Auth user ID. A person can use it before joining any workspace. The MCP host, project hint, provider model, conversation and transport session are optional metadata. None establishes ownership.

First generate and review the Better Auth schema for the installed Drizzle adapter, email/password and bearer configuration. Check actual table names and key types in the generated schema. Commit the initial SQL and Drizzle metadata through the existing workflow after plan approval. On a disposable DB, verify sign-up, sign-in, session expiry and sign-out against the existing handler paths. Provision scoped runtime roles separately from migration ownership. Confirm whether the current Neon HTTP migrator can apply the policy, grant and role DDL as configured. Keep existing environments on a separately reviewed migration and rollback path. [Current schema](../packages/db/src/schema/index.ts), [Better Auth Drizzle adapter](https://better-auth.com/docs/adapters/drizzle), [existing migration entrypoint](../packages/db/src/migrate.ts)

## Entities

| Entity | Planned contents and invariants | Index or constraint |
| --- | --- | --- |
| Better Auth identity tables | Auth-generated user, account, session and verification tables. Persona data references the actual user primary key. | Use the generated schema and review its constraints with the pinned version. |
| `personas` | One parent row per user, onboarding timestamp and current learning consent. This row provides the per-user write lock. The greatest committed version is the active version. | Primary key `user_id`, foreign key to auth user with erase cascade. |
| `persona_versions` | Immutable version number, typed approved preferences, schema and policy version, source kind and optional safe provenance ID. Record base or restored version without copying free-form feedback text into history. | Primary key `(user_id, version)`, unique command ID per user, indexed optional proposal ID with same-owner FK. Read latest over the primary key in descending version order. |
| `feedback_events` | Owner, verified channel and connection reference, intent, provenance category, optional short sanitized excerpt, typed candidate patch, eligible scope, base version and review state. | Unique `(user_id, submission_key)` with canonical payload fingerprint. Queue index `(user_id, status, created_at, id)`. Ensure same-owner references. |
| `mcp_connections` | Public random ID, owner, digest, scope set, resource binding, display label, issued/expiry/revoked times. Optional coarse successful-use timestamp. | Unpredictable primary ID, unique `(user_id, id)`, index owner and issue time, limit number of unexpired connections. |
| `project_scopes` | P1. User-approved project identifiers and display labels. Use a user-owned stable label or opaque ID without uploading absolute paths, repo remotes or branch names automatically. | Unique `(user_id, id)`. Composite owner reference from memory or credential scope. |
| `memories` | P1. Owner, reviewed content, kind, scope, state, provenance, confidence category, sensitivity, `created_at`, `last_accessed_at`, `expires_at`, optional supersession link. Keep sensitive fields and search text out of logs. | Unique `(user_id, id)`. Partial approved index on `(user_id, scope_kind, project_id, created_at DESC, id)`. Index expirations for cleanup. Add GIN over a server-generated `tsvector` only after verifying query plans. |
| `policy_events` | Minimal decision metadata where needed for rejection, activation or security investigation. Store operation, reason code, policy version, time and actor/source category plus owned reference when required. | Owner plus time. Short retention. Exclude raw request bodies, prompts, contact data and tokens. |
| `evaluation_runs`, `evaluation_results` | P1 optional DB records for owner-scoped eval artifacts. P0 emits a versioned manifest and synthetic run results locally. Store condition, model ID, run metadata and scored metrics, with approved excerpts only. | Unique synthetic case/condition/repetition per run. Cascade owned runs and results on user data deletion. |

Use relational columns for identity, foreign keys, scope, status, consent, ordering, idempotency and time. Use bounded JSONB for typed preference snapshots and candidate patches that should evolve with a schema version. Validate before writing and after loading. Reject unknown schema versions with a typed availability error pending a migration. Keep safety rules and prompts in private server code. A policy-version string in a row records which deployed rules evaluated an action.

```mermaid
erDiagram
  AUTH_USER ||--o| PERSONA : owns
  PERSONA ||--o{ PERSONA_VERSION : has
  AUTH_USER ||--o{ FEEDBACK_EVENT : submits
  FEEDBACK_EVENT o|--o| PERSONA_VERSION : proposes
  AUTH_USER ||--o{ MCP_CONNECTION : authorizes
  AUTH_USER ||--o{ PROJECT_SCOPE : owns
  AUTH_USER ||--o{ MEMORY : approves
  PROJECT_SCOPE o|--o{ MEMORY : limits
  AUTH_USER ||--o{ POLICY_EVENT : owns
  AUTH_USER ||--o{ EVALUATION_RUN : owns
  EVALUATION_RUN ||--o{ EVALUATION_RESULT : measures
```

Feedback states can be `recorded`, `needs_review`, `approved`, `rejected` or `expired`. Transient and factual feedback may receive an acknowledgment without retaining its text or producing a candidate. Candidate rows expire and require renewed review after a material change to snapshot, scope or policy. An approved event can refer to its resulting version by lookup on the version's unique proposal reference. Keep peer links owner-aware. Confirm DB constraints permit deliberate scoped erasure without orphaned derived rows.

## Enforcement and credential access

- Use an application role with no `BYPASSRLS` and no ownership of scoped tables. Put ordinary user reads and writes through `withUser`, with bound `app.user_id` from verified identity. Enable and force RLS and use owner equality in both `USING` and `WITH CHECK`. Treat an absent or empty setting as no actor. Grant per operation and keep explicit owner predicates for query plans and defense in depth. A privileged migration or ops role has a separate lifecycle. [Existing scoped transactions](../packages/db/src/tenant.ts), [PostgreSQL row security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
- Keep identity verification on a narrow server-only path. The demo token carries a random public lookup ID and an independent high-entropy secret. DB stores a digest of the secret, compares credentials without returning the digest to callers, and returns only verified owner, scopes, resource and lifetime. Require a current credential check on every request. Use a dedicated verifier capability with no persona/memory privileges. The candidate on the existing pool is a narrowly granted DB function with dedicated non-login ownership, qualified names and restricted search path, with PUBLIC execution removed. Its grant, row-policy bypass assumptions and query shape require live tests. A separate least-privilege verifier connection is an alternative if role restrictions prevent that design. Query persona and memory through `withUser` after verification. [Credential strategy](MCP_INTEGRATION.md)
- Require composite foreign keys such as `(user_id, project_id)` where attaching child rows to scoped objects. Prefer generic access errors for private IDs. Keep user scope in DB queries even for fixed evaluation fixtures when they operate on owned data.
- Test all user-owned tables with two users and an actorless pooled transaction as the actual app role. Cover SELECT/INSERT/UPDATE/DELETE, changed owner attempts, wrong scope, cross-owner join/reference, rollback, pooled connection reuse, disabled credential and erasure. Inspect catalog flags and grants. Test identity tables through the Better Auth handler and verify the persona role cannot read auth account secrets.

## Version transactions and idempotency

Onboarding creates the parent and Version 1 in a transaction. Concurrent or repeated completion returns the existing compatible result or an explicit conflict. On edit, approval or restore, lock the parent row, check the owned command key for replay, and compare the client's base version against the latest committed version. Normalize and fingerprint the bounded request so a reused key with a different request is rejected. Validate the candidate against the current code policy, append the next numbered immutable snapshot and settle the proposal in one transaction. Return the recorded version for a matching retried command. Restrict normal updates to parent metadata and proposal state. Erasure has an explicit, audited lifecycle.

Read context from the currently committed head. Policy is applied again when compiling old stored data, including after restore or a rollback of the app release. If policy or schema processing fails, return a typed unavailable result. No cached success can authorize a write or lift revocation. At P0 read directly from the DB. At P1 consider a bounded cache keyed by verified user, normalized scope, version, policy and approved-memory generation. Use credential verification before consulting it, and update it only after a successful commit.

## Memory intake and retrieval

```mermaid
flowchart LR
  P["Explicit proposed fact or memory"] --> V["Validate owner, provenance, consent and content"]
  V -->|reject| Drop["Discard text and return safe reason"]
  V --> Q["Pending review"]
  Q -->|approve| DB[("User-owned approved records")]
  T["Authorized bounded retrieval request"] --> F["Filter owner, scope, approval, sensitivity and expiry"]
  DB --> F
  F --> R["Rank eligible candidates"]
  R --> C["Return minimum quoted content within the budget"]
```

| Memory class | MVP treatment |
| --- | --- |
| Profile | Store stable facts only when intentionally provided or reviewed. Scope by user or a verified project. Allow corrections and deletion. |
| Preferences | Use the versioned persona for typed preferences. A memory can provide factual support or provenance. |
| Semantic | P1, explicitly approved facts about a project or task. Use a source reference or a user-authored note with an expiry option. |
| Episodic | P1, short approved decisions or corrections. Store concise summaries, with a default expiry. |
| Session | Transient host or request context. Leave transcripts and whole conversations at the host. |
| Project | P1 scope applied to other memory kinds. A user-owned and authorized project selection is required before retrieval. |

Ingestion requires an explicit allowlisted request, app-side size limits, sensitive-data checks and a visible approval step. Record source kind, created/approved times, categorical confidence and ownership. Decline credentials and sensitive material outside the reviewed memory policy. Superseding a memory deactivates the prior item immediately. Model output can propose candidate data, with a verified user action required for eligibility.

For retrieval, select only permitted columns under RLS. Filter by owner, approved/unsuperseded status, unexpired time, permitted sensitivity and exact scope. Apply a candidate cap before ranking and stable order for ties. Begin with normalized tags and PostgreSQL text-search matching if needed. Rank by project-scope match, query/tag relevance, then recent creation time and confidence. Restrict memory output to a small top-k, initially up to three. Limit snippet size and render as quoted data. Log counts and timings with sensitive content removed. Measure relevance on labeled fixtures before introducing hybrid ranking or pgvector. If justified, generate embeddings only from consented content with disclosed provider exposure, and enforce eligibility in the database before candidate delivery. [Postgres full-text search indexes](https://www.postgresql.org/docs/current/textsearch-indexes.html), [pgvector filtering and index trade-offs](https://github.com/pgvector/pgvector#filtering)

## Retention and deletion

Proposed initial defaults are 90 days for episodic notes, 30 days for inactive pending candidates and optional sanitized feedback excerpts, and 30 days for user-linkable policy metadata. Stable profile and approved persona versions stay until deletion. Allow explicit earlier expiry and erasure. Confirm defaults with the team before launch. Reads exclude expired and superseded content immediately. A bounded scheduled cleanup can be added using the existing runtime or deploy scheduler when needed.

An authenticated erase action should remove the active profile, all versions, memory, candidates, credentials, optional vector data, derived per-user results and relevant audit references. Account deletion uses Better Auth's reviewed path plus owned data cascades. For a profile-only erase, keep the account and require onboarding again. Revoke credentials and prevent concurrent writes using the same scoped transaction rules. Invalidate local caches, and test that subsequent reads either see the pre-erase transaction snapshot or the fully erased state. Backup lifecycle and host transcript copies need separate retention disclosure. Report success only for confirmed deletions within Persona OS.

## Implemented storage and retention

The migration chain creates the Better Auth identity tables and seven owned application tables. Persona, feedback, memory, credential and evaluation records cascade from the profile parent. Write commands serialize on a per-owner transaction lock. An active persona and its eligible memory load from a read-only repeatable snapshot. The credential verifier checks the audience, expiry and revocation before opening a persona read.

Memory intake requires a user-authored note, explicit save and separate approval. A correction deactivates the existing note immediately and places the replacement in review. Personal retrieval and exact owned project retrieval each apply their own scope filter. The index-backed candidate query excludes pending, expired, superseded and restricted notes. The service ranks exact task matches first, then freshness, confidence and ID. The export caps the result at three approved items and 4 KiB for the entire envelope.

On the labeled disposable PostgreSQL corpus, 30 warm retrievals gave Precision@3 of 1.00, median 0.76 ms and p95 0.90 ms. The query plan selected an owner/project index. This small fixture measures database filtering and ranking. Deployment latency and the value of embeddings require a separate comparison before adding infrastructure. [Live memory tests](../packages/db/test/live/memory.test.ts)

Pending reviews become ineligible after 30 days. Episodic notes default to 90 days and credentials to 24 hours. The server enforces these deadlines on use. Profile erasure removes the owned rows in one transaction and returns the existing user to onboarding. The dashboard clears affected query and mutation caches. Physical pruning of expired rows outside profile erasure and the backing infrastructure's backup retention still require an operations policy.
