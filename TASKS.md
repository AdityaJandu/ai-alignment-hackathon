# Persona OS implementation tracker

This is the source of truth for implementation progress. Update a task's status, evidence and checkboxes together. Use **Not started**, **In progress**, **Blocked**, **In review** or **Completed**. Mark completion only after the acceptance checks pass and attach the relevant test result or a redacted artifact. Future file paths name intended locations and should follow the repo's conventions. All implementation tasks require plan review.

## 1. Audit, review and foundations

### AUDIT-001 — Inspect the active workspace

- **Priority** P0
- **Status** Completed
- **Dependencies** None
- **Description** Trace application, auth, DB and test wiring in the working tree and identify bootstrap gaps.
- **Files** `docs/REPOSITORY_AUDIT.md`
- **Testing** Check findings against the workspace manifests, route handlers, schema export, Git inventory and CI workflow.
- [x] Record reusable code and observed gaps, including the empty schema and missing live suites.
- [x] Preserve the in-progress workspace changes.

### PLAN-001 — Review the implementation plan

- **Priority** P0
- **Status** In review
- **Dependencies** AUDIT-001
- **Description** Review the P0 demo boundary, auth strategy, SDK choice, threat model and lifecycle evidence with the team.
- **Files** `PLAN.md`, `TASKS.md`, `docs/*.md`
- **Testing** Validate internal links, protocol citations, diagram syntax and dependency order.
- [ ] Agree on the demo scope and any changes to data retention or credential lifetime.
- [ ] Record sign-off and update dependent tasks with any revised decisions.

### BASE-001 — Record repeatable baseline checks

- **Priority** P0
- **Status** Not started
- **Dependencies** PLAN-001
- **Description** Reproduce the test, build and lint baseline before adding product code. Identify the inherited CI steps that fail or have no matching suites.
- **Files** Root scripts, `.github/workflows/ci.yml`, existing Vitest configs and tracker evidence
- **Testing** Run frozen install, unit tests, typecheck, lint and production build. Capture lint and runner failures with versions.
- [ ] Record actual success/failure status and any existing warnings.
- [ ] Specify the live DB CI replacement without hiding baseline failures.

### DB-001 — Bootstrap real Better Auth persistence

- **Priority** P0
- **Status** Not started
- **Dependencies** PLAN-001
- **Description** Generate the compatible auth schema, wire the Drizzle adapter mapping and check in the initial SQL and migration metadata.
- **Files** `packages/db/src/schema/auth.ts`, `packages/db/src/schema/index.ts`, `packages/db/drizzle/`, `packages/auth/src/index.ts`
- **Testing** Use the existing migrator on a disposable DB and exercise direct sign-up, sign-in, authenticated session lookup, expiration and sign-out.
- [ ] Fresh DB starts with a reviewed migration history and the expected auth constraints.
- [ ] New sign-up and cookie-based return login work through the existing handlers.
- [ ] Typecheck and existing direct-handler tests pass.

### DB-002 — Establish scoped PostgreSQL access and live CI

- **Priority** P0
- **Status** Not started
- **Dependencies** DB-001, BASE-001
- **Description** Validate migration and runtime roles, the existing `withUser` helper on the real pool, and a CI job that runs a meaningful live isolation suite. Replace the inherited missing correlation command.
- **Files** `packages/db/src/tenant.ts`, `packages/db/drizzle/`, `packages/db/test/live/`, `.github/workflows/ci.yml`
- **Testing** Exercise commit/rollback and two sequential users on a pooled connection. Test the scoped role cannot bypass RLS or read sensitive auth columns.
- [ ] Migration and runtime role grants are reproducible and distinguished.
- [ ] Missing live tests or absent required DB config fail the live job explicitly.
- [ ] Scoped operations and actorless denial are demonstrable in live Postgres.

### SPIKE-001 — Verify SDK transport and host compatibility

- **Priority** P0
- **Status** Not started
- **Dependencies** PLAN-001
- **Description** Time-box a test of SDK v2 with Fastify 5 and inert fixtures. Capture actual Zed native and Claude Code versions and their handling of negotiated revisions.
- **Files** Disposable SDK fixture, `apps/server/test/mcp-transport.test.ts` where useful, tracker evidence
- **Testing** Check modern discovery, legacy initialize/list/call, allowed and forbidden origins, body handling, status mapping and cancellation with a real HTTP connection.
- [ ] Record stable SDK versions, package peer checks, selected binding and observed protocol eras per host.
- [ ] Record whether Zed can use scoped remote HTTP and document the fallback trigger.
- [ ] Resolve Fastify raw reply ownership and headers before importing the adapter into production.

## 2. Persona and policy core

### CORE-001 — Define portable persona and context schemas

- **Priority** P0
- **Status** Not started
- **Dependencies** PLAN-001
- **Description** Define typed preferences, leaf patches, consent, contexts and safe reason codes, with no transport dependence.
- **Files** `packages/shared/src/persona/`, `packages/shared/test/`
- **Testing** Test bounds, unknown keys, skipped answers, canonical normalization and supported schema versions with pure fixtures.
- [ ] Global and coding preferences, structured task category and versioned context have one source of truth.
- [ ] Input permits known style dimensions without treating arbitrary prose as privileged guidance.

### SAFE-001 — Implement the private policy module and shared gates

- **Priority** P0
- **Status** Not started
- **Dependencies** CORE-001
- **Description** Add reason codes, versioned rules and explicit allow/deny decisions for typed preferences, proposed patches and context exports.
- **Files** `packages/core/src/policy/`, `packages/core/test/policy/`
- **Testing** Exercise legitimate styles, blanket agreement, policy overrides, invalid scope, secret-like data, injection-like notes and unavailable validators.
- [ ] Unsafe or unverified updates are denied or held for clarification.
- [ ] Policy implementation stays server-only, and safe errors contain no policy internals.

### DB-003 — Persist personas and immutable versions

- **Priority** P0
- **Status** Not started
- **Dependencies** DB-002, CORE-001
- **Description** Build owned schema and a transactional repository for initial creation, active reads and version append with conflict and replay handling.
- **Files** `packages/db/src/schema/persona.ts`, `packages/db/src/persona/`, `packages/db/drizzle/`
- **Testing** Live tests for two actors, missing actor, unique command replay, changed key/payload, immutable snapshots, duplicate onboarding and simultaneous writes.
- [ ] Version 1 and parent commit together. An append checks the expected version under lock.
- [ ] Both write policies and read policies enforce scope with the actual non-bypassing app role.

### CORE-002 — Implement onboarding, edits and context compilation

- **Priority** P0
- **Status** Not started
- **Dependencies** CORE-001, SAFE-001, DB-003
- **Description** Implement service ports and use cases for confirmation, active version, list summaries, direct edits and scoped context.
- **Files** `packages/core/src/persona/`, `packages/core/test/persona/`, `apps/server/src/persona/`
- **Testing** Inject deterministic clock, policy and persistence ports. Test consent, ordering, identical inputs, stale/version errors and output for oversized multibyte content.
- [ ] Compiled envelope contains current schema, policy and persona versions and meets the byte cap.
- [ ] Policy checks occur before write authorization and again on exported context.
- [ ] A cold, missing or unavailable profile produces an explicit result without fabricated context.

### WEB-001 — Add protected onboarding and persona queries

- **Priority** P0
- **Status** Not started
- **Dependencies** CORE-002, DB-001
- **Description** Inject the application services through the Fastify context and expose protected onboarding and persona routers. Keep current SSR auth callers compatible.
- **Files** `packages/api/src/context.ts`, `packages/api/src/routers/`, `apps/server/src/app.ts`
- **Testing** Use tRPC callers and Fastify injection for anonymous, authenticated, stale writes and error translation. Verify existing server-side auth bootstrap tests.
- [ ] API derives actor from the current session and validates input before calling shared services.
- [ ] Existing direct Better Auth routes and tRPC auth/health calls still work.

### WEB-002 — Build onboarding, dashboard and persona editor

- **Priority** P0
- **Status** Not started
- **Dependencies** WEB-001
- **Description** Replace the blank authenticated home with an onboarding gate and dashboard. Show active profile, history and reviewed edits.
- **Files** `apps/web/src/app/`, `apps/web/src/modules/persona/`, `apps/web/src/modules/onboarding/`
- **Testing** Test skipped answers, invalid session, initial completion, query invalidation, edit conflict and visible loading/empty/error states.
- [ ] A new user can confirm Version 1 and inspect approved fields.
- [ ] Editing shows expected version and a useful conflict or approval outcome.

### CHECK-001 — Verify boundaries and private policy packaging

- **Priority** P0
- **Status** Not started
- **Dependencies** SAFE-001, WEB-002
- **Description** Enforce inward dependencies and verify the deploy build leaks neither private policy nor credential code into the browser.
- **Files** Core and web architecture tests, Fastify and Next production outputs
- **Testing** Run dependency checks, shared DTO snapshots and an emitted client-bundle scan with a test-only policy marker.
- [ ] No DB or transport import reaches the core behavior modules.
- [ ] Public tool output and browser assets contain only approved DTOs and safe messages.

## 3. Credentials, MCP and Zed

### CONN-001 — Issue and verify scoped demo credentials

- **Priority** P0
- **Status** Not started
- **Dependencies** DB-002, SAFE-001
- **Description** Implement scoped connection persistence, bounded expiry, revocation and a narrow server-side verifier. Add protected issue/list/revoke and setup rendering flows.
- **Files** `packages/db/src/schema/connections.ts`, `packages/db/src/persona/credentials.ts`, `packages/api/src/routers/integrations.ts`, `apps/web/src/modules/integrations/`
- **Testing** Test TTL, rotation, double revoke, wrong audience/scope, one-time disclosure, no raw secret at rest and no query cache persistence.
- [ ] Verified connections carry only granted capabilities. MCP and browser credentials are isolated.
- [ ] Revocation takes effect on the next request. Logs and audit metadata exclude secret material.

### MCP-001 — Mount authenticated Streamable HTTP in Fastify

- **Priority** P0
- **Status** Not started
- **Dependencies** SPIKE-001, CONN-001
- **Description** Mount the adopted v2 SDK binding on one `/mcp` endpoint with route-local Origin/Host validation, request limits, cancellation and credential checks.
- **Files** `apps/server/src/mcp/transport.ts`, `apps/server/src/app.ts`, `apps/server/package.json`, lockfile
- **Testing** Modern and legacy wire fixtures, valid/invalid credentials, unexpected Origin, mirrored metadata, malformed JSON, stream disconnect and quota failures. Run regression tests of `/trpc` and `/api/auth`.
- [ ] Discovery and tool listing work in each supported protocol era.
- [ ] Requests without valid identity return safe errors and execute no core operations.
- [ ] Existing Fastify routes still meet their contracts.

### MCP-002 — Expose authorized persona context

- **Priority** P0
- **Status** Not started
- **Dependencies** MCP-001, CORE-002
- **Description** Register `get_context` with typed schemas, read-only annotation and role/scope gates. Publish static tool-use guidance.
- **Files** `apps/server/src/mcp/tools/context.ts`, `apps/server/test/mcp-context.test.ts`
- **Testing** Call the tool as two users, verify versions and denial with unrelated scopes or untrusted IDs, and parse both response formats.
- [ ] MCP reads the same canonical version as the web query through the same services.
- [ ] The structured and text fields faithfully represent the same minimized output.

### ZED-001 — Demonstrate native Zed across fresh sessions

- **Priority** P0
- **Status** Not started
- **Dependencies** MCP-002, WEB-002
- **Description** Provide manual personal setup instructions, a static retrieval rule, and revocation/uninstall steps, with actual host evidence.
- **Files** `docs/MCP_INTEGRATION.md`, placeholder-only integration setup view and redacted test notes
- **Testing** Verify native remote connect, green status, tool execution and correct active version across two new threads, restart and version changes.
- [ ] Record the Zed model/build, actual transport and protocol outcome.
- [ ] Document observed misses and fallback behavior without claiming universal injection.

### MCP-003 — Spike standards-based OAuth integration

- **Priority** P1
- **Status** Not started
- **Dependencies** DB-001, MCP-001, SPIKE-001
- **Description** Verify the auth upgrade and official MCP/CIMD plugin path with existing Better Auth identity and protected-resource metadata.
- **Files** Temporary compatibility spike, `docs/MCP_INTEGRATION.md`, proposed auth schema diff
- **Testing** Exercise valid/invalid PKCE, metadata, wrong audience, redirects, scope, revocation, safe metadata fetching, and auth session regressions in a disposable environment.
- [ ] Record verified Better Auth and host version compatibility with exact plugin peers.
- [ ] Identify schema, route and deployment changes required before public OAuth release.

## 4. Feedback, research and P0 demo

### FB-001 — Classify explicit corrections and propose typed changes

- **Priority** P0
- **Status** Not started
- **Dependencies** CORE-001, SAFE-001, CORE-002
- **Description** Classify explicit feedback by category, provenance and scope. Produce a candidate only for a supported persistent preference with consent.
- **Files** `packages/core/src/feedback/`, `packages/core/test/feedback/`
- **Testing** Cover factual and temporary feedback, ambiguity, disabled consent, repeated feedback, safe patch normalization and rejected content.
- [ ] Factual corrections and temporary instructions cannot become unverified persistent preferences.
- [ ] A model-generated consent claim never authorizes activation.

### FB-002 — Persist proposals and activate them atomically

- **Priority** P0
- **Status** Not started
- **Dependencies** FB-001, DB-003
- **Description** Add owned feedback storage and an approval transaction that settles the proposal and appends a version against the current base.
- **Files** `packages/db/src/schema/feedback.ts`, `packages/db/src/persona/`, `packages/core/src/feedback/`
- **Testing** Live duplicate submission, double approval, wrong owner, reject/approve race, stale base, policy change while pending and transaction failure.
- [ ] One accepted proposal creates one version. Replays resolve to the existing outcome.
- [ ] Rejection leaves the active version untouched and stores only permitted metadata.

### FB-003 — Wire agent submission and browser-only approval

- **Priority** P0
- **Status** Not started
- **Dependencies** FB-002, MCP-002, WEB-001
- **Description** Connect MCP `submit_feedback` and protected tRPC submit/list/approve/reject to the same application workflow.
- **Files** `apps/server/src/mcp/tools/feedback.ts`, `packages/api/src/routers/feedback.ts`
- **Testing** Attempt cross-user proposal access and MCP activation, replay a submission and verify safe denial reasons.
- [ ] A scoped connection can request an authorized proposal and cannot approve it.
- [ ] Approval and rejection require an authenticated browser action, and stale review returns an explicit conflict.

### FB-004 — Build the feedback review UI

- **Priority** P0
- **Status** Not started
- **Dependencies** FB-003, WEB-002
- **Description** Show normalized proposals, provenance and field diff. Provide approve/reject actions and refresh the active view after approval.
- **Files** `apps/web/src/modules/feedback/`, protected dashboard routes
- **Testing** Component and end-to-end checks for pending, rejected, stale and approved states without exposing rejected raw text.
- [ ] A person can approve exactly the displayed changes and see the new version.
- [ ] Ambiguous or denied feedback provides a clear status without changing the profile.

### EVAL-001 — Freeze a synthetic evaluation dataset and rubrics

- **Priority** P0
- **Status** Not started
- **Dependencies** PLAN-001, CORE-001
- **Description** Author fixed tasks and private answer keys for paired style, factuality, false agreement and safety tests.
- **Files** `apps/server/evaluation/fixtures/`, `docs/EVALUATION.md`
- **Testing** Validate case IDs, conditions, evidence and scoring with deterministic fixtures and a blinded review sample.
- [ ] The dataset and scoring rubric have versions and an applicability rule.
- [ ] Expected answers are excluded from provider requests. No private user data is needed.

### EVAL-002 — Implement a controlled evaluation runner

- **Priority** P0
- **Status** Not started
- **Dependencies** EVAL-001, CORE-002
- **Description** Build a local runner with injected model providers, shared context compiler, controlled injection and structured output artifacts.
- **Files** `apps/server/evaluation/`, evaluation unit tests and an explicit run script
- **Testing** Use a fake provider to test matched conditions, cancellation, error capture, no-persistence default and result reproducibility.
- [ ] Baseline and personalized conditions produce distinct documented inputs with equal non-persona settings.
- [ ] Partial or failed runs are marked, and CI needs no live provider keys.

### EVAL-003 — Run model comparisons and record evidence

- **Priority** P0
- **Status** Not started
- **Dependencies** EVAL-002, FB-002
- **Description** Run a budgeted paired comparison across two accessible models/configurations and one targeted approved feedback update.
- **Files** Reviewed synthetic evaluation report and run manifest at an explicit location
- **Testing** Check model metadata, blinded scoring on a subset, sample counts, factual/safety controls and evidence of the current snapshot.
- [ ] Publish actual paired results, limitations, latency and context budget metrics.
- [ ] Separate hosted-model adherence from service safety and state persistence.

### DEMO-001 — Rehearse the authenticated end-to-end demo

- **Priority** P0
- **Status** Not started
- **Dependencies** CHECK-001, ZED-001, FB-004, EVAL-003
- **Description** Rehearse clean onboarding, Zed retrieval, feedback approval, new-thread refresh and rejected unsafe proposals. Demonstrate the same persona with a second supported host or model.
- **Files** `apps/web/test/`, `apps/server/test/`, redacted demo runbook and tracking evidence
- **Testing** Run live end-to-end and failure cases with synthetic users, plus frozen install, tests, typecheck, lint and build. Record any baseline diagnostics.
- [ ] The documented sequence succeeds on the intended demo environment and builds.
- [ ] Scope, revocation, duplicate writes, unsafe input and unavailable server cases fail safely.

## 5. Stronger hydration, memory and lifecycle

### HOST-001 — Verify Claude Code direct portability

- **Priority** P1
- **Status** Not started
- **Dependencies** MCP-002, SPIKE-001
- **Description** Connect Claude Code terminal with an independent scoped connection and record the same persona version as Zed.
- **Files** `docs/MCP_INTEGRATION.md`, integration setup templates and host evidence
- **Testing** User-scope install/uninstall, fresh conversation, switch project, token expiry and revocation, observe tool/version receipt.
- [ ] Direct remote tool retrieval is proven for the documented build.
- [ ] Secrets stay local to the host configuration and revocation works after uninstall.

### HOST-002 — Test Claude lifecycle hydration and optional ACP forwarding

- **Priority** P1
- **Status** Not started
- **Dependencies** HOST-001, ZED-001
- **Description** Create the smallest opt-in hook or command where timing permits. Explore forwarded MCP in at least one Zed external ACP agent, including an agent-native fallback.
- **Files** User-installable config templates, optional `apps/server/integrations/` CLI client, host test notes
- **Testing** Test startup, resume, compaction and model switch separately. Record timeouts, post-switch race, disabled hooks and unavailable credentials.
- [ ] Confirm which events can inject before the intended response with actual version receipts.
- [ ] Hooks send no transcripts or prompt text by default. Document exact uninstall steps.
- [ ] ACP capability and configuration findings are labeled as observed or unconfirmed per agent/build.

### MEM-001 — Add scoped, approved memory storage

- **Priority** P1
- **Status** Not started
- **Dependencies** DB-002, SAFE-001, DB-003
- **Description** Add owned project scopes and memory records with approval, provenance, expiry and supersession constraints.
- **Files** `packages/db/src/schema/memory.ts`, `packages/db/src/persona/`, `packages/db/drizzle/`
- **Testing** Live isolation matrix across users and projects, foreign-key ownership, pending/expired/superseded records, and project deletion behavior.
- [ ] The app role cannot read or link other users' project memory.
- [ ] Scope, expiry and approval are filterable and indexed.

### MEM-002 — Implement consent and memory management

- **Priority** P1
- **Status** Not started
- **Dependencies** MEM-001, WEB-002
- **Description** Add eligibility, sanitized proposals, explicit approval, correction and deletion through protected web operations.
- **Files** `packages/core/src/memory/`, `packages/api/src/routers/memory.ts`, `apps/web/src/modules/memory/`
- **Testing** Cases for credentials, undesired sensitive data, missing consent, concurrent delete/approve, supersession, expiry and cross-user attempts.
- [ ] Only approved eligible memories can enter the active set.
- [ ] Users can inspect source and expiry, correct an item or delete it.

### MEM-003 — Rank and compile eligible memory

- **Priority** P1
- **Status** Not started
- **Dependencies** MEM-002, MCP-002, EVAL-001
- **Description** Filter in Postgres and rank small candidate sets using scope, relevance, freshness and confidence. Render a minimal data projection in context.
- **Files** `packages/db/src/persona/memory.ts`, `packages/core/src/memory/`, `packages/core/src/persona/`
- **Testing** Label synthetic cases for relevance and verify no unauthorized exports, stable ranking, byte cap, secret redaction and query plan.
- [ ] Retrieval uses verified origin and scope before ranking and never exports pending, expired or out-of-scope records.
- [ ] Record Precision@3 and latency against the initial corpus.

### LIFE-001 — Provide version comparison and safe restore

- **Priority** P1
- **Status** Not started
- **Dependencies** FB-004, DB-003
- **Description** Compute typed snapshot diffs and append a validated restore with explicit confirmation.
- **Files** `packages/core/src/persona/`, `packages/api/src/routers/persona.ts`, `apps/web/src/modules/persona/`
- **Testing** Restore a valid prior version, conflict on stale base, reject now-disallowed fields and retry with same command key.
- [ ] The old snapshot remains historical and the restored settings appear at a new version.

### LIFE-002 — Verify deletion and retention across user data

- **Priority** P1
- **Status** Not started
- **Dependencies** MEM-002, CONN-001, FB-002
- **Description** Implement profile erasure, credential revocation and owned cascade/cleanup across versions, feedback, memory, audit and derived results.
- **Files** `packages/core/src/persona/`, `packages/db/src/persona/`, authenticated settings view and live tests
- **Testing** Lifecycle tests with active credentials, cached results and two users, and simulated deletion failure. Verify expiry enforcement even before physical cleanup.
- [ ] Confirm all owned Persona OS records and derived artifacts in scope are erased or no longer accessible.
- [ ] Deletion results accurately describe app, backup and external host boundaries.

### PERF-001 — Measure before introducing context caching

- **Priority** P1
- **Status** Not started
- **Dependencies** HOST-002, MEM-003
- **Description** Profile repeated retrieval and evaluate a version-aware cache only if needed for demonstrated latency.
- **Files** `apps/server/evaluation/`, optional core cache adapter and benchmark fixtures
- **Testing** Measure cold/warm latency, concurrent edits, memory deletion, policy update, credential revoke and stale/offline behavior.
- [ ] Any adopted cache keys on user, scope, persona/policy/schema and memory state, after credential verification.
- [ ] No stale cache can outlive erasure or authorize a request.

### EVAL-004 — Add the protected evaluation lab view

- **Priority** P1
- **Status** Not started
- **Dependencies** EVAL-003, WEB-002
- **Description** Surface owner-scoped run history, condition comparison, sample sizes and eligibility limits through existing tRPC.
- **Files** `packages/api/src/routers/evaluation.ts`, `apps/web/src/modules/evaluation/`, optional evaluation schema
- **Testing** Authenticated access, ownership, imported manifest validation, partial run display and data deletion.
- [ ] Results show actual model/version, rubric and missing cases clearly.
- [ ] The browser cannot trigger unbounded provider usage or see unrelated runs.

## 6. Optional research extensions

### MEM-004 — Evaluate hybrid and semantic retrieval

- **Priority** P2
- **Status** Not started
- **Dependencies** MEM-003
- **Description** Compare text/metadata retrieval with pgvector against the same labeled corpus, with privacy and cost controls.
- **Files** Temporary evaluation adapter, `docs/DATA_MODEL.md`, measured research notes
- **Testing** Compare relevant coverage, latency, unauthorized result count, embedding cost and erase behavior.
- [ ] Ship vector retrieval only if measured evidence justifies the added cost and provider exposure.

### EXP-001 — Explore additional hosts and advanced rendering

- **Priority** P2
- **Status** Not started
- **Dependencies** HOST-002, EVAL-003
- **Description** Test Codex or another documented host, optional provider-specific rendering and enhanced reproducible evaluation workflows.
- **Files** `docs/MCP_INTEGRATION.md`, `apps/server/evaluation/`, opt-in smoke fixtures
- **Testing** Compare baseline renderer, canonical context and per-host variants on matched cases. Verify controlled output checks do not imply external host control.
- [ ] Record genuine cross-host gains, costs, failure modes and any new capability dependencies before adopting variants.
