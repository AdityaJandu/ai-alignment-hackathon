# Persona OS architecture

This design reuses the Fastify server as a modular monolith. The Next.js dashboard and the MCP hosts are two interfaces to the same user-owned persona. Postgres holds versioned state. A server-only policy module governs what can be saved, returned and activated.

## System and dependency boundaries

```mermaid
flowchart LR
  Human["User"] --> Web["Existing Next.js dashboard"]
  Human --> Host["Zed or Claude Code"]
  Web --> Auth["Direct Better Auth handlers"]
  Web --> TRPC["Fastify tRPC"]
  Host --> MCP["Fastify /mcp"]
  TRPC --> Core["Persona, memory and feedback services"]
  MCP --> Core
  Core --> Policy["Private policy and context compiler"]
  Core --> Repo["Persistence ports"]
  Repo -. "implemented by" .-> Drizzle["Drizzle adapters"]
  Auth --> PG[("Neon Postgres")]
  Drizzle --> PG
  Eval["Controlled evaluation runner"] --> Core
```

| Location | Responsibility | Dependencies |
| --- | --- | --- |
| `packages/shared/src/persona/` | Zod schemas for approved fields, typed intent, public context and public error codes | Zod and plain types |
| `packages/core/src/persona/`, `memory/`, `feedback/` | Pure normalization and ranking, use cases and persistence ports | Shared contracts, injected clock and ports |
| `packages/core/src/policy/` | Policy rules, reason mapping, current policy version, and context safety checks | Typed domain inputs and pure validators |
| `packages/db/src/schema/` and `persona/` | Drizzle schema, scoped queries and transactional repositories | Drizzle, shared contracts as needed |
| `packages/api/src/routers/` | Zod validation, tRPC session and error mapping | Existing API procedures and injected use cases |
| `apps/server/src/mcp/` | SDK negotiation, credential adapter, tool registration, cancellation and response mapping | Official SDK, Fastify and injected use cases |
| `apps/server/src/persona/` | Construct services, credential repository and adapters | Core, DB, auth, platform |
| `apps/web/src/modules/` | Onboarding, dashboard, version and consent views | Local UI components and existing `src/lib` gateways |
| `apps/server/evaluation/` | Offline test runner, provider adapters and versioned corpus | Core through injection, model providers only inside evaluation adapters |

Pure application services consume typed ports. Fastify is the composition root for the MVP. Each data family has one application writer. The DB adapters own SQL and transaction handling. Auth owns identity and session tables. Have core and DB meet through structural types at composition time. A new package becomes worthwhile only when a second production runtime needs independent deployment or reuse.

### tRPC and MCP use the same services

```mermaid
sequenceDiagram
  participant W as Next web
  participant T as tRPC router
  participant M as MCP tool
  participant C as Core service
  participant P as Policy
  participant D as User-scoped DB adapter
  alt Web request
    W->>T: Cookie-authenticated query or command
    T->>C: Verified browser actor and typed input
  else Model tool call
    M->>C: Verified connection actor and typed input
  end
  C->>P: Authorize operation and validate content
  P-->>C: Allow or deny with stable reason
  C->>D: Execute authorized operation in owned scope
  D-->>C: Projection or transaction result
  alt Web request
    C-->>T: Shared typed result
    T-->>W: tRPC response
  else Model tool call
    C-->>M: Shared typed result
  end
```

Supply Persona OS services through the existing `createTRPCContext` options on Fastify. Keep existing in-process SSR auth callers working with their current context. The MVP dashboard uses the existing browser tRPC gateway for persona queries and mutations. A later SSR spike can share a server-only composition module or use the existing tRPC HTTP client to preserve service behavior. Route handlers parse inputs and map errors. The service checks actor type, capability, target ownership and policy.

Use a discriminated internal actor for a verified browser session, scoped MCP connection, or controlled evaluation. Evaluation accepts synthetic fixtures by default and has no general user-data bypass. Use stable safe error codes for invalid input, no profile, forbidden scope, stale version, policy rejection, quota and temporary unavailability. Keep provider and DB causes in redacted server diagnostics. [Existing tRPC conventions](../packages/api/src/init.ts), [error translation](../packages/api/src/errors.ts), [MCP mapping](MCP_INTEGRATION.md)

## Web API and screens

The initial UI keeps direct Better Auth sign-up/sign-in, then routes a signed-in user with no active persona to onboarding. The authenticated home becomes a compact dashboard with active version, pending feedback and connections. Reuse the auth guard, shell, local form primitives, error boundary and query invalidation. Handle loading, empty, error and ready states. Keep credentials out of query caches, SSR dehydration, links and static config snippets.

| Router | Initial operations | Gate and UI |
| --- | --- | --- |
| `onboarding` | `status`, `complete` | Protected. Show a short skippable questionnaire, validation and the initial profile for review. |
| `persona` | `active`, `update`, `history`. Follow with `diff`, `restore`, `export`. | Protected. Require expected version and command key on edits. List version summaries before fetching details. Add rollback in P1. |
| `feedback` | `submit`, `pending`, `approve`, `reject`. Add a history query later. | Protected with mutation limits and browser CSRF checks. Approval is an explicit click in the authenticated web review screen. Return safe reason codes and a proposed field diff. |
| `integrations` | `list`, `issue`, `revoke`, `setup` | Protected with a fresh session check for issuance and revocation. Return the bearer secret once from the issue mutation. Show scopes, expiry and connection label in the UI. |
| `memory` | `list`, `detail`, `propose`, `approve`, `correct`, `delete` | P1. Protected. Allow intentional creation, review, expiration and deletion. |
| `evaluation` | `listRuns`, `getRun`, `compare` | P1. Protected and limited to authorized evaluation artifacts. P0 writes a synthetic run report from a local operator command. |

Onboarding asks for a small set of communication, collaboration and coding preferences, including whether learning proposals are wanted. Skipped fields remain unset. An authenticated completion action confirms the normalized initial version. Product copy describes measurable behavior choices and avoids psychological scoring.

## Persona and compiled context

Use enumerated or boolean options for frequently applied behaviors such as length, language, level of explanation, challenge style, when to ask, and preferred code and test conventions. Use bounded literal values for fields such as programming language names. Store global choices, a coding overlay and source metadata in typed snapshots. Add verified project overlays in P1. Loose prose can be a reviewed memory or feedback excerpt. It has no instruction authority.

The compiler receives verified actor and scope, validated task category, active persona version, current policy version and an optional privacy-approved memory projection. Apply eligible scope precedence, normalize a stable order and render vetted templates. Give priority to the current explicit task, minimal guidance and factual independence. Include metadata for `schemaVersion`, `personaVersion`, `policyVersion`, normalized scope, `generatedAt`, `expiresAt` and optional `maxContextBytes`. Return approved preferences and guidance separately from quoted memories. Use the same compiled object for structured MCP content and a JSON text fallback.

Start with a 4 KiB UTF-8 cap including metadata and all guidance, with an initial target of roughly 1,200 model input tokens to measure in evaluation. Reserve metadata and high-priority guidance first, then add whole validated items in deterministic order. Oversized items are omitted with a safe count. Bound task hints, list sizes and output before serialization. Token counts depend on the provider and rendering, so record measured usage. Preserve semantic fields across providers. Prototype model-specific rendering only if controlled results show a format-specific failure.

### Feedback classification and approval

```mermaid
flowchart TD
  In["Authorized explicit correction"] --> Consent["Check consent, scope and deduplication"]
  Consent --> Class["Classify intent and provenance"]
  Class --> Temp["Transient task or factual correction"]
  Class --> Proposal["Typed candidate patch"]
  Temp --> NoWrite["Acknowledge without changing persona"]
  Proposal --> Policy["Validate candidate with current policy"]
  Policy -->|deny| Reason["Safe reason and minimal audit metadata"]
  Policy -->|allow| Pending["Pending proposal and base version"]
  Pending --> Review["Browser review with field diff"]
  Review -->|reject| Closed["Close proposal"]
  Review -->|approve| Apply["Recheck policy and commit atomically"]
  Apply --> Version["New immutable version"]
```

Classify communication, formatting, technical workflow, factual correction, transient task instructions, persistent preferences, reinforcement and unsafe or unclear requests. For P0 accept an explicit feedback action with typed candidate fields plus an optional bounded excerpt. Start with deterministic rules and server validation. Ambiguous input stays unclassified or asks the user to select a candidate, and factual corrections stay local to the task unless separately verified and approved as scoped memory. A model may suggest a patch within the schema. It cannot grant consent or approve it.

Track repeated suggestions as evidence for review. A direct, authenticated user edit can activate immediately after policy validation because the edited diff is the explicit intent. Requests are idempotent. An approved concurrent change to the base version triggers a conflict and renewed review. Both interfaces share proposal provenance, policy checks and closure rules. [Safety](SAFETY.md) · [Storage](DATA_MODEL.md)

### Persona versioning

```mermaid
stateDiagram-v2
  state "Active Vn" as Active
  state "Proposal pending, Vn remains active" as Review
  [*] --> Uninitialized
  Uninitialized --> Active: Confirm onboarding to create V1
  Active --> Review: Submit candidate
  Review --> Active: Reject or expire without advancing
  Review --> Active: Approve and append Vn+1
  Active --> Active: Confirm edit or restore and append Vn+1
  Active --> Erased: Authorized data deletion
  Erased --> [*]
```

An active version is the greatest committed per-user version. Restore reads an older snapshot and appends a new, currently allowed snapshot. A policy revision can make previously stored fields ineligible for context immediately. Retain stable snapshots for history until erasure. Every new context retrieval checks the active version and policy. [Data invariants](DATA_MODEL.md)

## Alternatives and checks

- A separate MCP process would require another deploy path, auth integration and coordination. Mounting an SDK adapter in Fastify reuses one runtime. Verify HTTP transport behavior and existing route tests. Keep stdio as a thin bridge if a host requires it.
- A raw persona prompt would be quick to write and difficult to merge, audit or safely render. Typed dimensions plus brief reviewed notes support deterministic diffs and narrow validation. Test normalization, template ordering and version restore. Avoid a per-model prompt registry until evaluation shows a concrete need.
- An external moderation service or an LLM classifier as policy authority would introduce a new runtime dependency and uncertain classifications. Keep the policy versioned and local. Evaluate ambiguous cases with abstention, typed suggestions and user review. [Safety boundary](SAFETY.md)
- A separate vector store, broker or distributed worker would expand the deployment footprint. PostgreSQL can reject expired, cross-user, unapproved and out-of-scope memories before ranking. Revisit approximate retrieval after labeled relevance and latency measurements. [Memory retrieval strategy](DATA_MODEL.md)

Dependency review should test that core has no transport or Drizzle imports, each state-changing use case has one owner, clients cannot import private policy, and mocked adapters can be replaced with live adapters without altering policy decisions.
