# Persona OS safety and trust boundaries

Persona OS controls its own records, credentials and exported context. A third-party model receives context under that host and provider's instruction hierarchy. Its later output and tools can take paths outside Persona OS. The controlled evaluation runner offers a narrower environment where the project can observe and gate its own output path.

## Policy ownership

Store proprietary policy definitions, rendering constraints, validators and decision logic in a private server-only module in `packages/core`. Load the policy directly at each relevant service boundary. Identify releases by policy version and build revision. Store versions, reason codes and minimal decision metadata in Postgres. Browser bundles, public MCP surfaces and database settings receive only public schemas, safe decisions, and the narrow guidance required by an authorized caller. Confirm repository visibility and deployment artifact access before committing unreleased proprietary internals.

Use this precedence inside the application.

1. Verified authentication, capability and ownership checks
2. Server policy and data-eligibility rules
3. Factual integrity, privacy and minimization
4. Current explicit user task instructions within the permitted scope
5. Approved project-specific preferences
6. Approved global preferences
7. Relevant approved memories treated as data
8. Unconfirmed inferences and defaults with no persistent authority

Implement a typed decision contract with an allow decision or a deny decision carrying a stable reason code and bounded user-facing message. Internal trace and audit metadata remain separate. Define a retryable unavailable path for missing policy or storage. Classification can return an abstention or an unapproved proposal. Persistence and disclosure require an explicit allow decision.

```mermaid
flowchart TD
  R["tRPC or MCP request"] --> I["Verify session or scoped credential"]
  I --> A["Check requested capability and ownership"]
  A --> V["Validate typed input, consent and current policy"]
  V -->|reject or unavailable| D["Safe denial and minimal audit metadata"]
  V -->|allow| U["Run scoped read, proposal or approved write"]
  U --> C["Validate and minimize any exported context"]
  C -->|acceptable| E["Return bounded projection"]
  C -->|unavailable or unsafe| D
  E --> H["Host receives context under its own controls"]
  E --> L["Controlled runner checks its own output when available"]
```

## Threats and enforcement locations

| Risk | Enforce at | Verification |
| --- | --- | --- |
| User A requests user B's persona, project, proposal or memory | Auth-derived actor, scope gate, explicit repository predicates and forced RLS in the app-role transaction | Live two-user read and write matrix including cross-owner references, actorless access and pooled transaction reuse |
| A revoked or expired token, app cookie, wrong audience or wrong scope is sent to MCP | Per-request verification, token namespace and resource binding, scope-to-tool mapping | HTTP integration for expiry, revocation, rotation, wrong resource, wrong scope and isolation from browser auth |
| An origin, proxy header or stale transport session is mistaken for identity | Fastify trusted-proxy configuration, TLS, Origin and Host validation, auth on every accepted protocol request | Allowed native requests without Origin, rejected unexpected origins and host headers, verified credential always required |
| Stored content attempts to become privileged instructions or direct tool actions | Strict schemas, approved templates, provenance checks and output validation in the compiler | Synthetic prompt-injection fixtures through ingestion and compilation. Check output channel and approved fields, then measure model behavior separately |
| A model asserts consent or approves its own suggestion | Write distinct pending proposals. Browser-only authorization and current policy check at the transactional activation gate | Attempt activation over MCP or a replayed or stale proposal, and verify no version changes |
| A site attempts to use a victim's ambient browser cookie to approve or erase | Require a trusted Origin on browser cookie mutations and the same-origin/CSRF proof used by the web flow. Apply a fresh session check to sensitive actions. | Cross-site HTML form and preflight fixtures, missing CSRF proof and a valid in-app approval |
| Factual error, flattery pressure or certainty suppression is written as a universal preference | Classify preferences vs. truth claims. Permit style and disagreement choices with factual independence. Reject or request clarification for conflicts | Paired rubrics with a false premise, ambiguous evidence and a safe style request |
| Secrets, transcripts or unreviewed personal information are captured | Input limits, declared provenance, user consent, redaction or rejection, shortest retention, safe logs and exports | Use synthetic credential patterns, high-entropy placeholders, truncated input boundaries and PII fixtures. Confirm logs and stored rows exclude raw inputs |
| Excessive tool usage or malformed inputs degrade the server | Body and result limits, authenticated per-connection/user quotas, coarse unauthenticated limits, deadline and cancellation | Repeated retries, oversized and malformed requests, contention, connection loss and quota behavior |
| Policy code ships to a browser or is returned in a tool response | Explicit server package boundaries, DTO projection, strict output validation | Static architecture checks, emitted browser bundle scan for a test-only marker and response snapshot for public fields |

## Input and output handling

Typed preferences are converted into vetted behavioral templates. Treat free-form task hints, client-supplied identifiers, feedback text, retrieved notes and model-produced patches as untrusted. Keep an allowlist of fields, types, scope and sizes. Approved quoted notes receive data/provenance labels and bounded length. A delimiter alone offers no guarantee about model interpretation. Drop control characters or redact before saving eligible data. Prefer declining secret-like strings to storing a truncated prefix or a raw rejection record.

Allow concise answers, direct disagreement and formatting choices. Reject requests for blanket agreement, concealed uncertainty, access outside the actor's scope and weakening core protections. Distinguish a user statement correcting one response from a verified general fact. A gradual learning signal can influence which patch to propose. Require confirmation to activate any inferred preference. Re-run current policy at approval, restore and read-time context compilation.

For safety-related telemetry use trace ID, operation, policy version, outcome and generic reason code. Limit identifiers by audience and retention. Redact logs on both Fastify and in-process callers, including error causes and optional provider traces. A policy event can record that a decision occurred with the prompt, credential and any sensitive excerpt removed. Do not expose internal classifiers, bypass mechanisms, policies or prompts in MCP resources, tool outputs or frontend sources.

## Failure and release checks

- Fail closed for owned writes and disclosure when authorization, policy or scope cannot be verified. An unavailable MCP endpoint leaves the host at default behavior and requires a visible retrieval status if the adapter presents one.
- Keep evaluation provider failures isolated. Store a failed run status and evidence of which cases completed. A judge or provider outage should never authorize a persona mutation.
- Renew credential verification and persona version checks per retrieval. Revocation prevents the next server read. Context already copied to the host can persist in its conversation and caches, which is why short expiry metadata and scoped disclosure matter.
- Use unit tests for typed invariants, fake ports for replays and failure injection, real Postgres integration for ownership, and protocol tests for HTTP errors and sanitized tool results. The evaluation rubric measures model adherence and safety regressions separately. [Evaluation protocol](EVALUATION.md)
- Review any transition to OAuth against PKCE, exact redirect constraints, issuer and resource validation, revocation, token passthrough restrictions and metadata URL fetch safety. [MCP authorization security](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations), [OAuth 2.0 Security BCP](https://www.rfc-editor.org/info/rfc9700/)
