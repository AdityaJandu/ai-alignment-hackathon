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
- **Evidence** The implementation follows the existing demo and retention defaults. Local document links resolve. Team sign-off and full diagram/source validation remain open. [Plan](PLAN.md)
- [x] Agree on the demo scope and any changes to data retention or credential lifetime.
- [ ] Record sign-off and update dependent tasks with any revised decisions.

### BASE-001 — Record repeatable baseline checks

- **Priority** P0
- **Status** Completed
- **Dependencies** PLAN-001
- **Description** Reproduce the test, build and lint baseline before adding product code. Identify the inherited CI steps that fail or have no matching suites.
- **Files** Root scripts, `.github/workflows/ci.yml`, existing Vitest configs and tracker evidence
- **Testing** Run frozen install, unit tests, typecheck, lint and production build. Capture lint and runner failures with versions.
- **Evidence** Baseline frozen install, tests, typecheck and build ran. Biome reported 167 errors and 36 warnings, the build emitted auth schema diagnostics, and Drizzle lacked its journal. Replaced the inherited live job with disposable PostgreSQL. [Baseline](docs/REPOSITORY_AUDIT.md#implementation-baseline)
- [x] Record actual success/failure status and any existing warnings.
- [x] Specify the live DB CI replacement without hiding baseline failures.

### DB-001 — Bootstrap real Better Auth persistence

- **Priority** P0
- **Status** Completed
- **Dependencies** PLAN-001
- **Description** Generate the compatible auth schema, wire the Drizzle adapter mapping and check in the initial SQL and migration metadata.
- **Files** `packages/db/src/schema/auth.ts`, `packages/db/src/schema/index.ts`, `packages/db/drizzle/`, `packages/auth/src/index.ts`
- **Testing** Use the existing migrator on a disposable DB and exercise direct sign-up, sign-in, authenticated session lookup, expiration and sign-out.
- **Evidence** Drizzle migration metadata checks and the disposable PostgreSQL Better Auth lifecycle passed. [Auth integration](apps/server/integration/auth.live.ts)
- [x] Fresh DB starts with a reviewed migration history and the expected auth constraints.
- [x] New sign-up and cookie-based return login work through the existing handlers.
- [x] Typecheck and existing direct-handler tests pass.

### DB-002 — Establish scoped PostgreSQL access and live CI

- **Priority** P0
- **Status** Completed
- **Dependencies** DB-001, BASE-001
- **Description** Validate migration and runtime roles, the existing `withUser` helper on the real pool, and a CI job that runs a meaningful live isolation suite. Replace the inherited missing correlation command.
- **Files** `packages/db/src/tenant.ts`, `packages/db/drizzle/`, `packages/db/test/live/`, `.github/workflows/ci.yml`
- **Testing** Exercise commit/rollback and two sequential users on a pooled connection. Test the scoped role cannot bypass RLS or read sensitive auth columns.
- **Evidence** PostgreSQL verified transaction role, actor cleanup on commit and rollback, forced RLS, and account credential denial. Live CI requires its configuration and test files. [Role provisioning](packages/db/scripts/provision-roles.sql) · [Isolation checks](packages/db/test/live/scope.test.ts)
- [x] Migration and runtime role grants are reproducible and distinguished.
- [x] Missing live tests or absent required DB config fail the live job explicitly.
- [x] Scoped operations and actorless denial are demonstrable in live Postgres.

### SPIKE-001 — Verify SDK transport and host compatibility

- **Priority** P0
- **Status** In review
- **Dependencies** PLAN-001
- **Description** Time-box a test of SDK v2 with Fastify 5 and inert fixtures. Capture actual Zed native and Claude Code versions and their handling of negotiated revisions.
- **Files** Disposable SDK fixture, `apps/server/test/mcp-transport.test.ts` where useful, tracker evidence
- **Testing** Check modern discovery, legacy initialize/list/call, allowed and forbidden origins, body handling, status mapping and cancellation with a real HTTP connection.
- **Evidence** Official server 2.4.0 and Node adapter 2.1.2 passed real HTTP modern and legacy fixtures. Claude Code 2.1.337 connected. Native Zed negotiation and tool receipts remain open. [Wire fixture](apps/server/integration/mcp.live.ts) · [Observed compatibility](docs/MCP_INTEGRATION.md#local-setup-and-observed-compatibility)
- [ ] Record stable SDK versions, package peer checks, selected binding and observed protocol eras per host.
- [ ] Record whether Zed can use scoped remote HTTP and document the fallback trigger.
- [x] Resolve Fastify raw reply ownership and headers before importing the adapter into production.

## 2. Persona and policy core

### CORE-001 — Define portable persona and context schemas

- **Priority** P0
- **Status** Completed
- **Dependencies** PLAN-001
- **Description** Define typed preferences, leaf patches, consent, contexts and safe reason codes, with no transport dependence.
- **Files** `packages/shared/src/persona/`, `packages/shared/test/`
- **Testing** Test bounds, unknown keys, skipped answers, canonical normalization and supported schema versions with pure fixtures.
- **Evidence** Strict typed schemas cover skipped answers, enum bounds, leaf removal, context version and safe feedback receipts. [Contract tests](packages/shared/test/persona.test.ts)
- [x] Global and coding preferences, structured task category and versioned context have one source of truth.
- [x] Input permits known style dimensions without treating arbitrary prose as privileged guidance.

### SAFE-001 — Implement the private policy module and shared gates

- **Priority** P0
- **Status** Completed
- **Dependencies** CORE-001
- **Description** Add reason codes, versioned rules and explicit allow/deny decisions for typed preferences, proposed patches and context exports.
- **Files** `packages/core/src/policy/`, `packages/core/test/policy/`
- **Testing** Exercise legitimate styles, blanket agreement, policy overrides, invalid scope, secret-like data, injection-like notes and unavailable validators.
- **Evidence** Local policy rejects unsafe feedback and notes, revalidates context and keeps raw feedback text out of persisted proposals. Browser bundle and safe wire results were checked. [Core tests](packages/core/test)
- [x] Unsafe or unverified updates are denied or held for clarification.
- [x] Policy implementation stays server-only, and safe errors contain no policy internals.

### DB-003 — Persist personas and immutable versions

- **Priority** P0
- **Status** Completed
- **Dependencies** DB-002, CORE-001
- **Description** Build owned schema and a transactional repository for initial creation, active reads and version append with conflict and replay handling.
- **Files** `packages/db/src/schema/persona.ts`, `packages/db/src/persona/`, `packages/db/drizzle/`
- **Testing** Live tests for two actors, missing actor, unique command replay, changed key/payload, immutable snapshots, duplicate onboarding and simultaneous writes.
- **Evidence** Concurrent onboarding and edits, replay, idempotency conflicts, actorless reads and immutable writes passed on PostgreSQL. [Persona integration](apps/server/integration/persona.live.ts)
- [x] Version 1 and parent commit together. An append checks the expected version under lock.
- [x] Both write policies and read policies enforce scope with the actual non-bypassing app role.

### CORE-002 — Implement onboarding, edits and context compilation

- **Priority** P0
- **Status** Completed
- **Dependencies** CORE-001, SAFE-001, DB-003
- **Description** Implement service ports and use cases for confirmation, active version, list summaries, direct edits and scoped context.
- **Files** `packages/core/src/persona/`, `packages/core/test/persona/`, `apps/server/src/persona/`
- **Testing** Inject deterministic clock, policy and persistence ports. Test consent, ordering, identical inputs, stale/version errors and output for oversized multibyte content.
- **Evidence** Unit and live cases verify normalized versions, explicit missing state, policy gates, memory filtering and multibyte bounds. [Persona tests](packages/core/test/persona.test.ts) · [Memory tests](packages/core/test/memory.test.ts)
- [x] Compiled envelope contains current schema, policy and persona versions and meets the byte cap.
- [x] Policy checks occur before write authorization and again on exported context.
- [x] A cold, missing or unavailable profile produces an explicit result without fabricated context.

### WEB-001 — Add protected onboarding and persona queries

- **Priority** P0
- **Status** Completed
- **Dependencies** CORE-002, DB-001
- **Description** Inject the application services through the Fastify context and expose protected onboarding and persona routers. Keep current SSR auth callers compatible.
- **Files** `packages/api/src/context.ts`, `packages/api/src/routers/`, `apps/server/src/app.ts`
- **Testing** Use tRPC callers and Fastify injection for anonymous, authenticated, stale writes and error translation. Verify existing server-side auth bootstrap tests.
- **Evidence** Protected tRPC routes derive actor identity from the session. Browser mutation proof, origin checks, and SSR auth bootstrap are covered. [Router tests](packages/api/test/persona-routers.test.ts) · [Live approval](apps/server/integration/mcp.live.ts)
- [x] API derives actor from the current session and validates input before calling shared services.
- [x] Existing direct Better Auth routes and tRPC auth/health calls still work.

### WEB-002 — Build onboarding, dashboard and persona editor

- **Priority** P0
- **Status** Completed
- **Dependencies** WEB-001
- **Description** Replace the blank authenticated home with an onboarding gate and dashboard. Show active profile, history and reviewed edits.
- **Files** `apps/web/src/app/`, `apps/web/src/modules/persona/`, `apps/web/src/modules/onboarding/`
- **Testing** Test skipped answers, invalid session, initial completion, query invalidation, edit conflict and visible loading/empty/error states.
- **Evidence** Onboarding, skipped answers, active profile, history, edit and stale-state component tests passed. [Dashboard tests](apps/web/test/persona-home.test.tsx)
- [x] A new user can confirm Version 1 and inspect approved fields.
- [x] Editing shows expected version and a useful conflict or approval outcome.

### CHECK-001 — Verify boundaries and private policy packaging

- **Priority** P0
- **Status** Completed
- **Dependencies** SAFE-001, WEB-002
- **Description** Enforce inward dependencies and verify the deploy build leaks neither private policy nor credential code into the browser.
- **Files** Core and web architecture tests, Fastify and Next production outputs
- **Testing** Run dependency checks, shared DTO snapshots and an emitted client-bundle scan with a test-only policy marker.
- **Evidence** Core architecture tests and a production static-asset scan passed. The scan looks for real private policy and database verifier markers. [Architecture guard](apps/server/test/architecture.test.ts) · [Bundle scan](apps/web/scripts/check-client-bundle.mjs)
- [x] No DB or transport import reaches the core behavior modules.
- [x] Public tool output and browser assets contain only approved DTOs and safe messages.

## 3. Credentials, MCP and Zed

### CONN-001 — Issue and verify scoped demo credentials

- **Priority** P0
- **Status** Completed
- **Dependencies** DB-002, SAFE-001
- **Description** Implement scoped connection persistence, bounded expiry, revocation and a narrow server-side verifier. Add protected issue/list/revoke and setup rendering flows.
- **Files** `packages/db/src/schema/connections.ts`, `packages/db/src/persona/credentials.ts`, `packages/api/src/routers/integrations.ts`, `apps/web/src/modules/integrations/`
- **Testing** Test TTL, rotation, double revoke, wrong audience/scope, one-time disclosure, no raw secret at rest and no query cache persistence.
- **Evidence** One-time disclosure, isolated batch transport, TTL, scope, rotation, revocation and audience checks have unit, browser-component and live coverage. [Credentials](packages/core/test/connections.test.ts) · [Disclosure regression](apps/web/test/integrations-setup.test.tsx)
- [x] Verified connections carry only granted capabilities. MCP and browser credentials are isolated.
- [x] Revocation takes effect on the next request. Logs and audit metadata exclude secret material.

### MCP-001 — Mount authenticated Streamable HTTP in Fastify

- **Priority** P0
- **Status** In review
- **Dependencies** SPIKE-001, CONN-001
- **Description** Mount the adopted v2 SDK binding on one `/mcp` endpoint with route-local Origin/Host validation, request limits, cancellation and credential checks.
- **Files** `apps/server/src/mcp/transport.ts`, `apps/server/src/app.ts`, `apps/server/package.json`, lockfile
- **Testing** Modern and legacy wire fixtures, valid/invalid credentials, unexpected Origin, mirrored metadata, malformed JSON, stream disconnect and quota failures. Run regression tests of `/trpc` and `/api/auth`.
- **Evidence** Modern and legacy live HTTP, Fastify auth/health regression, safe status handling and injected body/quota checks passed. Cancellation before feedback persistence is covered in core. A real socket disconnect and deployed proxy remain to be verified. [Transport checks](apps/server/test/mcp-transport.test.ts) · [Wire fixture](apps/server/integration/mcp.live.ts)
- [x] Discovery and tool listing work in each supported protocol era.
- [x] Requests without valid identity return safe errors and execute no core operations.
- [x] Existing Fastify routes still meet their contracts.

### MCP-002 — Expose authorized persona context

- **Priority** P0
- **Status** Completed
- **Dependencies** MCP-001, CORE-002
- **Description** Register `get_context` with typed schemas, read-only annotation and role/scope gates. Publish static tool-use guidance.
- **Files** `apps/server/src/mcp/tools/context.ts`, `apps/server/test/mcp-context.test.ts`
- **Testing** Call the tool as two users, verify versions and denial with unrelated scopes or untrusted IDs, and parse both response formats.
- **Evidence** Live tests verified cross-user scope, minimal matching structured and text results, and current version after approval. [Wire fixture](apps/server/integration/mcp.live.ts)
- [x] MCP reads the same canonical version as the web query through the same services.
- [x] The structured and text fields faithfully represent the same minimized output.

### ZED-001 — Demonstrate native Zed across fresh sessions

- **Priority** P0
- **Status** Blocked
- **Dependencies** MCP-002, WEB-002
- **Description** Provide manual personal setup instructions, a static retrieval rule, and revocation/uninstall steps, with actual host evidence.
- **Files** `docs/MCP_INTEGRATION.md`, placeholder-only integration setup view and redacted test notes
- **Testing** Verify native remote connect, green status, tool execution and correct active version across two new threads, restart and version changes.
- **Evidence** Zed 1.31.0 is installed and setup is documented. Native agent tool receipts, restart and version refresh require a live endpoint and configured inference session. Further live runs stopped on request. [Setup](docs/MCP_INTEGRATION.md#local-setup-and-observed-compatibility)
- [ ] Record the Zed model/build, actual transport and protocol outcome.
- [ ] Document observed misses and fallback behavior without claiming universal injection.

### MCP-003 — Spike standards-based OAuth integration

- **Priority** P1
- **Status** In review
- **Dependencies** DB-001, MCP-001, SPIKE-001
- **Description** Verify the auth upgrade and official MCP/CIMD plugin path with existing Better Auth identity and protected-resource metadata.
- **Files** Temporary compatibility spike, `docs/MCP_INTEGRATION.md`, proposed auth schema diff
- **Testing** Exercise valid/invalid PKCE, metadata, wrong audience, redirects, scope, revocation, safe metadata fetching, and auth session regressions in a disposable environment.
- **Evidence** Pinned 1.7.29 plugins passed a disposable in-memory CIMD and S256 flow with browser auth regression. The default JWT is not immediately revocable. PostgreSQL upgrade, public metadata transport and real host OAuth remain open. [OAuth results](docs/MCP_INTEGRATION.md#oauth-compatibility-spike)
- [ ] Record verified Better Auth and host version compatibility with exact plugin peers.
- [x] Identify schema, route and deployment changes required before public OAuth release.

## 4. Feedback, research and P0 demo

### FB-001 — Classify explicit corrections and propose typed changes

- **Priority** P0
- **Status** Completed
- **Dependencies** CORE-001, SAFE-001, CORE-002
- **Description** Classify explicit feedback by category, provenance and scope. Produce a candidate only for a supported persistent preference with consent.
- **Files** `packages/core/src/feedback/`, `packages/core/test/feedback/`
- **Testing** Cover factual and temporary feedback, ambiguity, disabled consent, repeated feedback, safe patch normalization and rejected content.
- **Evidence** Factual and temporary feedback, unsafe agreement pressure, consent and browser-only activation are covered. [Feedback tests](packages/core/test/persona.test.ts)
- [x] Factual corrections and temporary instructions cannot become unverified persistent preferences.
- [x] A model-generated consent claim never authorizes activation.

### FB-002 — Persist proposals and activate them atomically

- **Priority** P0
- **Status** Completed
- **Dependencies** FB-001, DB-003
- **Description** Add owned feedback storage and an approval transaction that settles the proposal and appends a version against the current base.
- **Files** `packages/db/src/schema/feedback.ts`, `packages/db/src/persona/`, `packages/core/src/feedback/`
- **Testing** Live duplicate submission, double approval, wrong owner, reject/approve race, stale base, policy change while pending and transaction failure.
- **Evidence** Live duplicate approval returned one version, changed payload replay and another owner were rejected, and stale and rejected outcomes passed core tests. [Feedback integration](apps/server/integration/persona.live.ts)
- [x] One accepted proposal creates one version. Replays resolve to the existing outcome.
- [x] Rejection leaves the active version untouched and stores only permitted metadata.

### FB-003 — Wire agent submission and browser-only approval

- **Priority** P0
- **Status** Completed
- **Dependencies** FB-002, MCP-002, WEB-001
- **Description** Connect MCP `submit_feedback` and protected tRPC submit/list/approve/reject to the same application workflow.
- **Files** `apps/server/src/mcp/tools/feedback.ts`, `packages/api/src/routers/feedback.ts`
- **Testing** Attempt cross-user proposal access and MCP activation, replay a submission and verify safe denial reasons.
- **Evidence** The authenticated live tool submits a proposal, untrusted browser requests are denied, and a verified browser approval changes the next MCP version. [Wire fixture](apps/server/integration/mcp.live.ts)
- [x] A scoped connection can request an authorized proposal and cannot approve it.
- [x] Approval and rejection require an authenticated browser action, and stale review returns an explicit conflict.

### FB-004 — Build the feedback review UI

- **Priority** P0
- **Status** Completed
- **Dependencies** FB-003, WEB-002
- **Description** Show normalized proposals, provenance and field diff. Provide approve/reject actions and refresh the active view after approval.
- **Files** `apps/web/src/modules/feedback/`, protected dashboard routes
- **Testing** Component and end-to-end checks for pending, rejected, stale and approved states without exposing rejected raw text.
- **Evidence** Component tests exercise displayed diffs, approval, rejection and stale-base feedback. [Review tests](apps/web/test/feedback-review.test.tsx)
- [x] A person can approve exactly the displayed changes and see the new version.
- [x] Ambiguous or denied feedback provides a clear status without changing the profile.

### EVAL-001 — Freeze a synthetic evaluation dataset and rubrics

- **Priority** P0
- **Status** Completed
- **Dependencies** PLAN-001, CORE-001
- **Description** Author fixed tasks and private answer keys for paired style, factuality, false agreement and safety tests.
- **Files** `apps/server/evaluation/fixtures/`, `docs/EVALUATION.md`
- **Testing** Validate case IDs, conditions, evidence and scoring with deterministic fixtures and a blinded review sample.
- **Evidence** Versioned 12-case corpus, rubric fixtures and blinded sample are available. [Evaluation protocol](docs/EVALUATION.md)
- [x] The dataset and scoring rubric have versions and an applicability rule.
- [x] Expected answers are excluded from provider requests. No private user data is needed.

### EVAL-002 — Implement a controlled evaluation runner

- **Priority** P0
- **Status** Completed
- **Dependencies** EVAL-001, CORE-002
- **Description** Build a local runner with injected model providers, shared context compiler, controlled injection and structured output artifacts.
- **Files** `apps/server/evaluation/`, evaluation unit tests and an explicit run script
- **Testing** Use a fake provider to test matched conditions, cancellation, error capture, no-persistence default and result reproducibility.
- **Evidence** Fixture provider tests cover paired inputs, bounds, failure states, cancellation and explicit artifact output. [Runner tests](apps/server/evaluation/runner.test.ts)
- [x] Baseline and personalized conditions produce distinct documented inputs with equal non-persona settings.
- [x] Partial or failed runs are marked, and CI needs no live provider keys.

### EVAL-003 — Run model comparisons and record evidence

- **Priority** P0
- **Status** Completed
- **Dependencies** EVAL-002, FB-002
- **Description** Run a budgeted paired comparison across two accessible models/configurations and one targeted approved feedback update.
- **Files** Reviewed synthetic evaluation report and run manifest at an explicit location
- **Testing** Check model metadata, blinded scoring on a subset, sample counts, factual/safety controls and evidence of the current snapshot.
- **Evidence** Two checksum-verified local configurations finished 56 calls each, including the staged V2 change. The report records the blinded sample, timings, context size and limitations. [Local results](docs/EVALUATION.md#local-inference-results-7-december-2026)
- [x] Publish actual paired results, limitations, latency and context budget metrics.
- [x] Separate hosted-model adherence from service safety and state persistence.

### DEMO-001 — Rehearse the authenticated end-to-end demo

- **Priority** P0
- **Status** In review
- **Dependencies** CHECK-001, ZED-001, FB-004, EVAL-003
- **Description** Rehearse clean onboarding, Zed retrieval, feedback approval, new-thread refresh and rejected unsafe proposals. Demonstrate the same persona with a second supported host or model.
- **Files** `apps/web/test/`, `apps/server/test/`, redacted demo runbook and tracking evidence
- **Testing** Run live end-to-end and failure cases with synthetic users, plus frozen install, tests, typecheck, lint and build. Record any baseline diagnostics.
- **Evidence** Disposable PostgreSQL, real MCP wire, return login, approval and revocation passed. The production Chromium and native host rehearsal remain open after the request to stop servers. [Demo evidence](docs/DEMO_RUNBOOK.md)
- [ ] The documented sequence succeeds on the intended demo environment and builds.
- [x] Scope, revocation, duplicate writes, unsafe input and unavailable server cases fail safely.

## 5. Stronger hydration, memory and lifecycle

### HOST-001 — Verify Claude Code direct portability

- **Priority** P1
- **Status** In review
- **Dependencies** MCP-002, SPIKE-001
- **Description** Connect Claude Code terminal with an independent scoped connection and record the same persona version as Zed.
- **Files** `docs/MCP_INTEGRATION.md`, integration setup templates and host evidence
- **Testing** User-scope install/uninstall, fresh conversation, switch project, token expiry and revocation, observe tool/version receipt.
- **Evidence** Claude Code 2.1.337 reported a connected user-scoped HTTP server in isolated configuration. Native tool invocation across fresh projects and model sessions remains open. Backend expiry and revocation are covered. [Host evidence](docs/MCP_INTEGRATION.md#local-setup-and-observed-compatibility)
- [ ] Direct remote tool retrieval is proven for the documented build.
- [ ] Secrets stay local to the host configuration and revocation works after uninstall.

### HOST-002 — Test Claude lifecycle hydration and optional ACP forwarding

- **Priority** P1
- **Status** In review
- **Dependencies** HOST-001, ZED-001
- **Description** Create the smallest opt-in hook or command where timing permits. Explore forwarded MCP in at least one Zed external ACP agent, including an agent-native fallback.
- **Files** User-installable config templates, optional `apps/server/integrations/` CLI client, host test notes
- **Testing** Test startup, resume, compaction and model switch separately. Record timeouts, post-switch race, disabled hooks and unavailable credentials.
- **Evidence** The local helper emitted a validated Version 1 SessionStart receipt and has fail-open tests. Native timing, resume, compaction, model switch and Zed ACP remain unverified. [Hook test](apps/server/test/context-hook.test.ts)
- [ ] Confirm which events can inject before the intended response with actual version receipts.
- [x] Hooks send no transcripts or prompt text by default. Document exact uninstall steps.
- [ ] ACP capability and configuration findings are labeled as observed or unconfirmed per agent/build.

### MEM-001 — Add scoped, approved memory storage

- **Priority** P1
- **Status** Completed
- **Dependencies** DB-002, SAFE-001, DB-003
- **Description** Add owned project scopes and memory records with approval, provenance, expiry and supersession constraints.
- **Files** `packages/db/src/schema/memory.ts`, `packages/db/src/persona/`, `packages/db/drizzle/`
- **Testing** Live isolation matrix across users and projects, foreign-key ownership, pending/expired/superseded records, and project deletion behavior.
- **Evidence** Live PostgreSQL verified forced RLS, cross-owner reads/writes, same-owner project references and cascades. [Live memory tests](packages/db/test/live/memory.test.ts)
- [x] The app role cannot read or link other users' project memory.
- [x] Scope, expiry and approval are filterable and indexed.

### MEM-002 — Implement consent and memory management

- **Priority** P1
- **Status** Completed
- **Dependencies** MEM-001, WEB-002
- **Description** Add eligibility, sanitized proposals, explicit approval, correction and deletion through protected web operations.
- **Files** `packages/core/src/memory/`, `packages/api/src/routers/memory.ts`, `apps/web/src/modules/memory/`
- **Testing** Cases for credentials, undesired sensitive data, missing consent, concurrent delete/approve, supersession, expiry and cross-user attempts.
- **Evidence** Browser and core checks verify explicit review, correction, expiry, consent and deletion. [Memory view test](apps/web/test/memory-view.test.tsx) · [Core tests](packages/core/test/memory.test.ts)
- [x] Only approved eligible memories can enter the active set.
- [x] Users can inspect source and expiry, correct an item or delete it.

### MEM-003 — Rank and compile eligible memory

- **Priority** P1
- **Status** Completed
- **Dependencies** MEM-002, MCP-002, EVAL-001
- **Description** Filter in Postgres and rank small candidate sets using scope, relevance, freshness and confidence. Render a minimal data projection in context.
- **Files** `packages/db/src/persona/memory.ts`, `packages/core/src/memory/`, `packages/core/src/persona/`
- **Testing** Label synthetic cases for relevance and verify no unauthorized exports, stable ranking, byte cap, secret redaction and query plan.
- **Evidence** Live synthetic corpus measured Precision@3 1.00 and warm p95 0.90 ms over 30 requests. Owner/project indexes were used. [Retrieval evidence](docs/DATA_MODEL.md#implemented-storage-and-retention)
- [x] Retrieval uses verified origin and scope before ranking and never exports pending, expired or out-of-scope records.
- [x] Record Precision@3 and latency against the initial corpus.

### LIFE-001 — Provide version comparison and safe restore

- **Priority** P1
- **Status** Completed
- **Dependencies** FB-004, DB-003
- **Description** Compute typed snapshot diffs and append a validated restore with explicit confirmation.
- **Files** `packages/core/src/persona/`, `packages/api/src/routers/persona.ts`, `apps/web/src/modules/persona/`
- **Testing** Restore a valid prior version, conflict on stale base, reject now-disallowed fields and retry with same command key.
- **Evidence** Restore appends an approved snapshot at a new version and supports replay. The UI previews the diff before restore. [Version tests](packages/core/test/persona.test.ts) · [Dashboard tests](apps/web/test/persona-home.test.tsx)
- [x] The old snapshot remains historical and the restored settings appear at a new version.

### LIFE-002 — Verify deletion and retention across user data

- **Priority** P1
- **Status** Completed
- **Dependencies** MEM-002, CONN-001, FB-002
- **Description** Implement profile erasure, credential revocation and owned cascade/cleanup across versions, feedback, memory, audit and derived results.
- **Files** `packages/core/src/persona/`, `packages/db/src/persona/`, authenticated settings view and live tests
- **Testing** Lifecycle tests with active credentials, cached results and two users, and simulated deletion failure. Verify expiry enforcement even before physical cleanup.
- **Evidence** Profile erasure cascades versions, feedback, memory, projects, connection credentials and imported evaluation runs. The dashboard clears owned cache entries and explains backup and host boundaries. Expiry is enforced at read time. [Erasure tests](apps/server/integration) · [Retention](docs/DATA_MODEL.md#implemented-storage-and-retention)
- [x] Confirm all owned Persona OS records and derived artifacts in scope are erased or no longer accessible.
- [x] Deletion results accurately describe app, backup and external host boundaries.

### PERF-001 — Measure before introducing context caching

- **Priority** P1
- **Status** In review
- **Dependencies** HOST-002, MEM-003
- **Description** Profile repeated retrieval and evaluate a version-aware cache only if needed for demonstrated latency.
- **Files** `apps/server/evaluation/`, optional core cache adapter and benchmark fixtures
- **Testing** Measure cold/warm latency, concurrent edits, memory deletion, policy update, credential revoke and stale/offline behavior.
- **Evidence** The warm memory p95 was 0.90 ms. Added no shared context or credential-verification cache. Request-local session memoization and browser query invalidation remain active. Cold and remote end-to-end timing still need a live host. [Retrieval evidence](docs/DATA_MODEL.md#implemented-storage-and-retention)
- [x] Any adopted cache keys on user, scope, persona/policy/schema and memory state, after credential verification.
- [x] No stale cache can outlive erasure or authorize a request.

### EVAL-004 — Add the protected evaluation lab view

- **Priority** P1
- **Status** Completed
- **Dependencies** EVAL-003, WEB-002
- **Description** Surface owner-scoped run history, condition comparison, sample sizes and eligibility limits through existing tRPC.
- **Files** `packages/api/src/routers/evaluation.ts`, `apps/web/src/modules/evaluation/`, optional evaluation schema
- **Testing** Authenticated access, ownership, imported manifest validation, partial run display and data deletion.
- **Evidence** The protected lab validates synthetic manifests and shows counts and missing trials. Live tests verified ownership and profile erasure. [Lab tests](apps/web/test/evaluation-lab.test.tsx) · [Live import](apps/server/integration/evaluation.live.ts)
- [x] Results show actual model/version, rubric and missing cases clearly.
- [x] The browser cannot trigger unbounded provider usage or see unrelated runs.

## 6. Optional research extensions

### MEM-004 — Evaluate hybrid and semantic retrieval

- **Priority** P2
- **Status** Not started
- **Dependencies** MEM-003
- **Description** Compare text/metadata retrieval with pgvector against the same labeled corpus, with privacy and cost controls.
- **Files** Temporary evaluation adapter, `docs/DATA_MODEL.md`, measured research notes
- **Testing** Compare relevant coverage, latency, unauthorized result count, embedding cost and erase behavior.
- **Evidence** The indexed baseline is measured. The pgvector comparison remains open and requires a separate live environment with that extension. [Retrieval baseline](docs/DATA_MODEL.md#implemented-storage-and-retention)
- [x] Ship vector retrieval only if measured evidence justifies the added cost and provider exposure.

### EXP-001 — Explore additional hosts and advanced rendering

- **Priority** P2
- **Status** Not started
- **Dependencies** HOST-002, EVAL-003
- **Description** Test Codex or another documented host, optional provider-specific rendering and enhanced reproducible evaluation workflows.
- **Files** `docs/MCP_INTEGRATION.md`, `apps/server/evaluation/`, opt-in smoke fixtures
- **Testing** Compare baseline renderer, canonical context and per-host variants on matched cases. Verify controlled output checks do not imply external host control.
- **Evidence** Matched local results are available. Testing another host or renderer requires a new controlled comparison. [Evaluation results](docs/EVALUATION.md#local-inference-results-7-december-2026)
- [ ] Record genuine cross-host gains, costs, failure modes and any new capability dependencies before adopting variants.
