# Persona OS implementation plan

**Planning baseline** December 7, 2026. Existing TypeScript workspace with Next.js, Fastify, tRPC, Better Auth, Drizzle and PostgreSQL. Feature work begins after this plan is reviewed. [Repository audit](docs/REPOSITORY_AUDIT.md) · [Implementation tracker](TASKS.md)

## Goal and MVP

Users lose established communication and collaboration preferences when they change conversations, models and coding tools. Persona OS gives an authenticated user an editable, versioned persona that supported MCP hosts can retrieve. Feedback can suggest a typed update. The policy engine validates it and the user approves persistence. The study measures changes in behavior alongside factual accuracy, independence and safety.

The initial demo starts with real sign-up and onboarding, then installs a personal Zed MCP connection. Two separate Zed conversations retrieve the same active version. A correction from the agent creates a proposal, a browser review approves it, and a subsequent tool call returns the new version. A second tested model or host retrieves the same state. An unsafe proposal is denied without changing the active version. A controlled run compares at least two accessible model IDs or configurations under matched settings.

| Priority | Deliverable |
| --- | --- |
| **P0** | Clean DB auth bootstrap, typed onboarding, current persona and history, policy-checked context, versioned updates, MCP with scoped credentials, native Zed, feedback approval, minimal controlled evaluation and the end-to-end demo |
| **P1** | Claude Code assisted hydration, user-owned project scopes and reviewed memory, rollback, context refresh/caching evidence, standards-based OAuth spike, stronger regressions and an evaluation view |
| **P2** | Semantic retrieval if warranted, additional hosts, provider-specific rendering experiments, automated eval pipelines, export extensions and a reusable controlled harness |

The demo uses inference-time context. Claims about internal persona survival through training, weight updates or self-training require separate experiments. Third-party hosts and models own their instruction hierarchy and downstream behavior.

## Data flow

```mermaid
flowchart LR
  U["User signs in and confirms questionnaire"] --> W["Next dashboard through Better Auth and tRPC"]
  W --> S["Shared application services"]
  S --> D[("Owned versioned persona in PostgreSQL")]
  Z["Zed or Claude Code"] -->|get_context| M["Authenticated Fastify MCP endpoint"]
  M --> S
  S --> C["Policy checks and bounded context compiler"]
  C -->|Versioned envelope| Z
  Z -->|submit_feedback| M
  S --> P["Pending proposal"]
  P --> W
  W -->|Approve with current base version| S
  S -->|Append next version| D
```

The same core operations sit behind protected tRPC and standard MCP JSON-RPC. Fastify composes use cases with Drizzle adapters and policy. Keep browser session handling direct through Better Auth. The transport derives verified identity, core applies capability and policy checks, and the database enforces row ownership. The existing API-client gateways continue serving the Next app. Persona application data lives in Postgres, while proprietary policy stays in private version-controlled server code. [Component and API design](docs/ARCHITECTURE.md) · [Safety and threat model](docs/SAFETY.md)

## Major decisions

| Decision | Why and alternatives | Integration and verification |
| --- | --- | --- |
| **Reuse Fastify as the MCP host** | The existing app already provides HTTP lifecycle, logging and tRPC. A separate service introduces another deploy and authentication surface. | Pin the compatible official split SDK after review. Exercise modern and legacy stateless clients through `/mcp` beside existing routes. Use stdio only as a thin bridge if required. [MCP integration](docs/MCP_INTEGRATION.md) |
| **Zed native first, Claude Code terminal second** | Zed documents native MCP and personal instructions. Claude adds documented lifecycle injection on supported events. Codex is a strong alternate with a different hook lifecycle. | Test installed client builds, record tool receipts and supported paths. Prove direct connections first, then run an opt-in Claude start/resume/compaction/model-switch spike. [Harness comparison](docs/MCP_INTEGRATION.md#harness-comparison) |
| **Start with scoped demo credentials** | Per-host revocable credentials fit documented Authorization headers and the current pinned Better Auth. OAuth is the preferred production direction. The latest Better Auth MCP plugin requires a coordinated auth upgrade and schema verification. | Use existing web auth to issue and revoke MCP-specific tokens. Verify auth, user isolation, expiry, rotation and scope. Test OAuth discovery and consent in a separate milestone. [Authorization design](docs/MCP_INTEGRATION.md#authorization-decision) |
| **Typed snapshots and explicit confirmation** | Typed fields support deterministic formatting, version comparisons and validation. One large prompt obscures scope and conflicts. Model-based adaptation can propose improvements, with activation tracked to a verified user action. | Use shared Zod schemas, immutable version numbers and a per-user transaction lock. Test idempotent retry, conflicting versions, safe rollback and stale reads. [Persona lifecycle](docs/ARCHITECTURE.md#persona-and-compiled-context) |
| **Postgres first for owned memory** | Relational filters, recency and optional text search can cover a small curated corpus. Vector infrastructure increases privacy exposure and operational cost. | Reuse `withUser` after bootstrapping roles. Rank only approved, unexpired, in-scope data. Test relevance with labeled fixtures before adding embeddings. [Data model](docs/DATA_MODEL.md) |
| **Enforce policy inside server services** | Adapter-level validation alone leaves other entrypoints exposed. A classifier call alone is nondeterministic and adds another dependency. | Validate the proposed patch and recheck before approval, restore and export. Test all entrypoints, codes, trusted-scope rules, and emitted bundles. [Safety](docs/SAFETY.md) |
| **Measure host retrieval and model behavior independently** | The connection, tool retrieval and subsequent response can each succeed or fail independently. | Record version receipts and wire/hook behavior separately from paired controlled response scores. Use fixed synthetic cases, blinded rubrics, and actual results. [Evaluation protocol](docs/EVALUATION.md) |

## Implementation milestones

1. **Foundation.** Review the plan, capture baseline checks, evaluate SDK/host compatibility with inert data and establish Better Auth live schema and migrations. Require a real fresh-database sign-up/session test before building UI around authentication.
2. **Persona.** Add core contracts and policy, owned storage and initial version transactions. Implement protected onboarding, active profile, editor and history through existing tRPC.
3. **MCP and Zed.** Wire scoped credentials and the official SDK to Fastify. Deliver static retrieval guidance and a native Zed smoke test. Establish evidence for fresh conversations, reconnect and latest-version retrieval.
4. **Feedback and evaluation.** Implement typed correction and pending review, approval-to-new-version, safe rejection and pairwise model evaluation. Demonstrate a second direct connection or model configuration.
5. **Reliability and memory.** Add Claude lifecycle adapter and verified refresh events, reviewed memory, project scope and deletion, history diff/restore, and integration-level testing. Pursue OAuth and the evaluation UI as independent slices.

The first implementation tasks after approval are `BASE-001`, `DB-001` and `SPIKE-001`. Each can start from existing app paths. Resolve duplicate setup or infrastructure work using the acceptance criteria in [TASKS.md](TASKS.md).

## Testing and deployment

- **Unit and architecture tests** cover Zod bounds, normalization, context budgeting, conflicts, abstention, policy decisions and import rules. Use deterministic clocks, fixture actors and injected ports. Keep existing auth, gateway and contract tests.
- **Live PostgreSQL tests** start from the committed migration chain, exercise auth and scoped access with real roles, and cover idempotency, rollback, erasure, pool isolation and missing auth. Repair the inherited CI references to absent live suites when the new suite is added. [DB test findings](docs/REPOSITORY_AUDIT.md#tests-and-environment)
- **Protocol and host tests** exercise JSON-RPC, Origin validation, credential expiry/revocation, legacy handshake, current discovery, tool gating, quotas and duplicate requests. Use a real listener for response streaming/cancellation checks in an isolated test. Record Zed and Claude Code test evidence separately from official documentation.
- **End-to-end tests** exercise sign-up, onboarding, MCP retrieval, feedback, browser approval, updated persona across sessions, and denied unsafe updates. The same actor and storage checks apply from both interfaces. Include stale/unavailable fallback, memory deletion once available, and client bundle isolation.
- **Deploy** the existing Next and Fastify processes behind HTTPS using managed Postgres. Use the current direct migrator with a separately scoped migration role and an app runtime role. Configure exact Better Auth and API URLs, secure cookies, strict trusted proxy and allowed origins, and redact authorization headers and content. Forward MCP headers and path through the proxy with bounded timeouts. Redis remains optional for existing infrastructure. Avoid content cache in the first release. Use a demo connection toggle and a rollback procedure that disables MCP while preserving web access.

## Risks and decisions after the spikes

- The empty schema and missing committed migrations block a fresh authenticated demo until resolved. CI configuration and source comments describe legacy features beyond this checkout.
- Host support depends on version, sandbox, configuration scope and approval. SDK negotiation and auth must be measured on the intended builds. Personal instructions encourage retrieval across projects. Model tool choice and already-loaded context limit automatic refresh.
- A temporary token's security depends on scoped issuance, careful local storage and revocation. Keep access restricted to demo users. Require a tested OAuth release path for public onboarding.
- Stored facts and model-suggested changes can yield unwanted guidance. Bound data, classify with abstention, test output projections and keep policy mandatory at service boundaries.
- Small evaluation samples can support measured examples and directional comparisons. Preserve reproducibility metadata and report uncertain, partial and conflicting results. Open questions include renderer effects, persistence after compaction, the value of curated memory, and the difference between asserted values and observed behavior. [Research questions](docs/EVALUATION.md#open-research-questions)

## Detailed documents

- [Repository audit](docs/REPOSITORY_AUDIT.md)
- [Architecture and tRPC boundaries](docs/ARCHITECTURE.md)
- [MCP protocol, authentication and harness integration](docs/MCP_INTEGRATION.md)
- [Proprietary safety architecture](docs/SAFETY.md)
- [Database, persona versions and memory](docs/DATA_MODEL.md)
- [Evaluation methodology](docs/EVALUATION.md)
- [Persistent implementation tracker](TASKS.md)
