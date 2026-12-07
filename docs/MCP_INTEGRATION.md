# MCP and harness integration

Research snapshot from December 7, 2026. **Zed native Agent is the first target. Claude Code terminal is the second target.** The matrix describes published capabilities. The exact client builds, wire negotiation and hook timing still require local compatibility tests. Passing a protocol fixture does not establish that a host calls a tool before inference.

## Wire protocol and stable TypeScript SDK

The current published protocol revision is **2026-07-28**. Modern Streamable HTTP uses per-request metadata and headers, a POST endpoint and request-scoped responses. It provides `server/discover` and omits the connection-scoped `initialize` handshake. Initialization-based revisions including `2025-11-25` remain relevant to installed clients. Use the official v2 SDK's default `legacy: 'stateless'` compatibility path on the same endpoint and let the SDK decide the protocol era. Test modern discovery and legacy initialize/list/call with authenticated client fixtures. The modern protocol does not use a GET event stream. The SDK's default stateless legacy handler answers session GET/DELETE with 405. A legacy HTTP+SSE server is outside the initial deployment. [Current spec](https://modelcontextprotocol.io/specification/2026-07-28), [versioning and compatibility](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning), [Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http), [legacy SDK guide](https://ts.sdk.modelcontextprotocol.io/v2/serving/legacy-clients.html)

Use the stable split SDK published as `@modelcontextprotocol/server@2.4.0` with `@modelcontextprotocol/node@2.1.2` for its Node adapter. The registry reports Node >=20, which fits CI's Node 24. Consider the official `@modelcontextprotocol/fastify@2.0.1` helpers only if they replace checks cleanly within the current server. The documented example creates its own Fastify instance. Use `createMcpHandler` and `toNodeHandler` inside the existing instance with a narrow plugin and validation. Use `@modelcontextprotocol/client@2.4.0` for protocol tests and an optional thin hook/stdio adapter. The registry's `@modelcontextprotocol/sdk@1.32.2` is the older monolithic package. Use one SDK line within each runtime. Verify peer ranges and Fastify integration when implementation begins. [Official SDK release](https://github.com/modelcontextprotocol/typescript-sdk/releases/tag/v2.4.0), [SDK package guide](https://ts.sdk.modelcontextprotocol.io/v2/), [Fastify guide](https://ts.sdk.modelcontextprotocol.io/v2/serving/fastify.html)

- Register `/mcp` beside `/trpc` and the direct auth handlers. Use route-local body limits, authenticating before disclosure or execution. Pass Fastify's parsed body to the Node handler and attach the verified credential context through its supported request mechanism. Test response ownership and stream cancellation with real Node HTTP as well as Fastify injection. Confirm whether `reply.hijack()` is appropriate for the chosen adapter and how to retain logs, trace IDs and timeouts when it owns the raw response.
- Set allowed exact public hosts and browser origins explicitly, reject unexpected values, permit a missing Origin for native clients, and keep host validation and credential checks. Test the target reverse proxy's forwarding and timeout behavior. On each request resolve the actor freshly; use the transport ID only for diagnostics if a legacy client supplies one.
- Preserve JSON-RPC error behavior for malformed requests and unsupported methods. Use HTTP authorization errors at the ingress, and typed tool result errors for expected domain outcomes. Never include private IDs, internal policy details or original exceptions in public errors. Maintain bounded JSON and request-scoped SSE support as required by the negotiated protocol.

## Tools, prompts and resources

| Entry | P0 contract | Authority |
| --- | --- | --- |
| `get_context` | Bounded input with a known task category and optional safe scope hint. Returns user-approved persona fields, rendered guidance, context and policy versions, expiry and any eligible memory. P0 returns a fresh envelope even if a `knownPersonaVersion` hint matches. | `persona:read`. P1 adds `memory:read` for the optional memory portion. Read-only annotation and real server enforcement. |
| `submit_feedback` | Bounded explicit correction, optional typed proposed patch and client idempotency key. Returns receipt, pending or closed status and a generic reason when relevant. | `feedback:submit`. Side-effect and idempotency annotations reflect actual behavior. No approval or profile write capability. |
| `get_persona_version` and `get_feedback_status` | Add in P1 only if hooks or the demo benefit from a cheap version/status check. Keep the response scoped and compact. | Verification and corresponding read scope required on each call. |
| Standalone memory proposal/retrieval | P1 adds only where context retrieval and web approval prove insufficient. Reuse the same policy and scoped data path. | Intent-specific capability and typed ownership checks. |

Return validated structured results and a safe JSON text fallback for clients that display only text. Annotations guide clients and approvals. Authorization lives in the service. Prefer one read tool for hydration over separate persona, version and memory calls. Register an optional static onboarding prompt once Zed's prompt behavior has been tested. Its job is to direct the user or model to retrieve live context. Resources and prompts can be surfaced differently by hosts, so omit privileged or personal resource catalogs from P0. Keep server instructions static and limited to usage guidance. Publish through `server/discover` for modern clients and initialization metadata for supported legacy clients. [Tool schemas and structured outputs](https://modelcontextprotocol.io/specification/2026-07-28/server/tools), [discovery](https://modelcontextprotocol.io/specification/2026-07-28/server/discover), [prompts](https://modelcontextprotocol.io/specification/2026-07-28/server/prompts), [resources](https://modelcontextprotocol.io/specification/2026-07-28/server/resources)

## Authorization decision

Use **per-connection, pre-issued scoped bearer credentials for the limited hackathon demo**, with controlled participants and a visible expiry. Both primary clients document custom Authorization headers. Keep this explicit demo mode gated in deployment. Public onboarding should use standards-based MCP OAuth after the compatibility spike. Existing Better Auth browser sessions authenticate the user to issue and revoke connections. Existing session bearer tokens cannot call `/mcp` and MCP tokens cannot authenticate to tRPC or Better Auth.

Issue an independent random secret with a public credential lookup ID, returning it once via the authenticated UI. Store the digest, owner, scopes, issuance/expiry and revocation state. Start with 24-hour expiry, optional shorter rotation, one credential per host, and only `persona:read` and explicit `feedback:submit` for demo connections. Grant `memory:read` separately after memory ships. Never grant a model approval, direct persona write or account permissions. Check resource binding, revocation, expiry and scope on every request, with a uniform missing/invalid credential response and bounded attempts. Require recent verified browser auth for issuance and explicit UI approval for activation. TLS for remote hosts, no secrets in URLs or logs, local config only, rotate on suspected disclosure. [Credential storage](DATA_MODEL.md), [safety gates](SAFETY.md)

```mermaid
sequenceDiagram
  participant U as User in web app
  participant A as Direct Better Auth
  participant T as Protected integrations procedure
  participant H as MCP host
  participant M as MCP ingress
  participant D as Credential verifier
  U->>A: Sign in
  U->>T: Issue scoped demo connection with verified session
  T-->>U: One-time secret and exact resource URL
  U->>H: Install personal config explicitly
  H->>M: Scoped token on each HTTPS MCP request
  M->>D: Verify credential, resource, TTL and capability
  D-->>M: Verified user and permissions or denial
  M-->>H: Authorized result or safe rejection
```

For production OAuth, investigate Better Auth's current `@better-auth/mcp` integration with JWT and `@better-auth/cimd` for this spec revision. The current plugin registry versions checked were **1.7.29**, with peer ranges requiring Better Auth **^1.7.29**. The workspace locks **1.7.10**. Keep the demo on the existing auth dependency. Spike and review a coordinated upgrade, plugin schema additions, custom API base path, issuer and consent pages, metadata discovery and compatibility against both hosts. The MCP plugin configures the OAuth provider role, so adding a second OAuth provider plugin is unnecessary. Require authorization code with PKCE S256, appropriate redirect handling and CSRF/state, RFC 9728 protected resource metadata, audience/resource binding per RFC 8707, short access-token lifetimes and rotation/revocation strategy. Test revocation lag for signed tokens and authorization metadata fetch restrictions. Preserve the existing direct browser auth mount. The demo's pre-issued token flow does not advertise OAuth discovery. [Better Auth MCP plugin](https://better-auth.com/docs/plugins/mcp), [published MCP plugin peers](https://registry.npmjs.org/@better-auth%2fmcp/latest), [MCP Authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/index), [RFC 8707](https://www.rfc-editor.org/info/rfc8707), [RFC 9728](https://www.rfc-editor.org/info/rfc9728)

## Harness comparison

**Documented** means the cited vendor or protocol docs describe the feature for the listed surface. **Test pending** marks behavior this project still needs to run. **Unconfirmed** means the documents reviewed do not establish the capability for that surface. Local plugins, cloud runtimes and external agents can have different behavior.

| Host / surface | MCP transport and auth | Tools, prompts and resources | Persistent guidance and hooks | Data and enforcement limits |
| --- | --- | --- | --- | --- |
| **Zed native Agent** | Local command/stdio and remote URL. Authorization header and standard OAuth documented. Streamable HTTP negotiation is test pending. | Tools and prompts documented. Other feature coverage and automatic server-instruction usage unconfirmed. | Personal and project `AGENTS.md` and skills. Set a static retrieval instruction. General pre-inference, compaction and model-switch hooks unconfirmed. | Tool approvals can gate calls. No documented general transcript/output gate for this adapter. [MCP](https://zed.dev/docs/ai/mcp), [instructions](https://zed.dev/docs/ai/instructions) |
| **Zed external ACP agents** | Zed can forward MCP config. ACP v1 requires local stdio support and advertises HTTP/SSE as optional. Per-agent config/header/OAuth forwarding test pending. | Agent-specific. Check forwarded and native configuration separately to avoid duplicate tool catalogs. | ACP supports `session/new`, optional load/resume and capability-gated systemPrompt for a client that controls ACP. Standard Zed setup grants Persona OS no such client control. | ACP session IDs, prompts and updates exist at the ACP boundary. A forwarded server receives its MCP calls only. [Zed external agents](https://zed.dev/docs/ai/external-agents), [ACP session setup](https://agentclientprotocol.com/protocol/v1/session-setup) |
| **Claude Code terminal** | Streamable HTTP and stdio documented. Custom Authorization headers, OAuth and user-wide server config. | Tool discovery, resource references and MCP prompts documented. Tool invocation and automatic instructions require testing with the installed build. | `CLAUDE.md`, skills, `SessionStart` startup/resume/compact, `UserPromptSubmit`, `PreCompact`/`PostCompact`, tool hooks, `Stop`, and `PostModelSwitch` since v2.1.251. | Selected events expose session IDs, prompt or response data. Only supported events can inject or block. `PostModelSwitch` can inject for a later request and cannot block the switch. [MCP](https://code.claude.com/docs/en/mcp.md), [hooks](https://code.claude.com/docs/en/hooks.md), [instructions](https://code.claude.com/docs/en/memory.md) |
| **OpenAI Codex CLI and IDE** | Local stdio and Streamable HTTP. Bearer from environment, static/env headers and OAuth with CIMD/DCR documented. Config sharing applies to the same Codex host. | Tools and server instructions documented. Prompt and resource UX requires targeted verification. | `AGENTS.md`, skills, trusted hooks for session start, prompt submit, compaction and tool events. SessionStart can run before the MCP server is ready. | Some hooks add developer context or gate actions. Fields such as thread/transcript metadata and last assistant message depend on the event. No model-switch event confirmed in reviewed docs. [MCP](https://learn.chatgpt.com/docs/extend/mcp?surface=cli), [hooks](https://learn.chatgpt.com/docs/hooks) |
| **Cursor / Grok Build Agents Window** | Official Cursor MCP docs redirect to Grok Build's Agents Window. There, local stdio, remote HTTP/SSE, headers and OAuth are documented. Compatibility with an older Cursor build is unconfirmed. | Tools, prompts and resources documented for Agents Window. | Rules, `AGENTS.md`, skills, `sessionStart`, `beforeSubmitPrompt`, `preCompact`, tool and response hooks on the documented surface. | Some events observe only, while supported prompt/tool hooks can block. Verify actual context injection, session/response fields and model-switch behavior in the selected build. [MCP](https://docs.grok.com/build/agents-window/mcp), [rules](https://docs.grok.com/build/agents-window/rules), [hooks](https://docs.grok.com/build/agents-window/hooks) |
| **VS Code Copilot harness** | Remote HTTP, stdio, protected credentials and personal configuration documented. Test custom-header and OAuth behavior in the selected Copilot build and execution environment. | Tool invocation and experimental interactive results documented. Verify prompts/resources and server instructions for the current Copilot harness. | Instructions and agent skills. Session start/resume, prompt submit, pre-compact and tool hooks documented, with event-specific settings. | Prompt/tool hooks can block where documented. Check exact payload fields, supported environments and whether assistant outputs are observable before promising validation. [MCP](https://code.visualstudio.com/docs/agent-customization/mcp-servers), [config](https://code.visualstudio.com/docs/agents/reference/mcp-configuration), [hooks](https://code.visualstudio.com/docs/agent-customization/hooks) |
| **Continue** | Official config documents stdio and Streamable HTTP, with SSE also listed. Test auth behavior and client revision if needed. | Verify tool, prompt and resource handling on the installed agent surface. | Config, rules and prompts are documented. Lifecycle hooks with authenticated context injection unconfirmed. | Candidate only if the selected targets need a fallback. [Continue MCP documentation](https://docs.continue.dev/customize/deep-dives/mcp) |

## Three levels of reliable hydration

### 1. Zed native with ordinary MCP

Set up one personal context server through **Settings → AI → MCP Servers → Add Remote Server**. Use the HTTPS endpoint and scoped header in local user config. Provide a placeholder-only example with `context_servers.persona-os.url` and `headers.Authorization`. Add an optional line to the user's personal `AGENTS.md` asking the agent to call `get_context` on a fresh task or after loss of context. A tool-only smoke check names the tool explicitly. The demo separately records whether a fresh thread calls it without a user reminder. Record approval prompts, active model, client build and observed version receipt. If the host skips the call, it proceeds normally and the demo records a hydration miss.

```mermaid
flowchart LR
  Z["Zed personal MCP config"] --> H["Native agent or external agent path"]
  H -->|HTTPS when supported| M["Fastify MCP endpoint"]
  H -. "Optional approved stdio bridge" .-> B["Local MCP client bridge"]
  B --> M
  M --> S["Shared persona services"]
```

```mermaid
sequenceDiagram
  participant H as Fresh host conversation
  participant A as Optional lifecycle hook
  participant M as Persona OS MCP
  participant P as Postgres
  alt Harness-assisted session start
    A->>M: get_context through an authenticated MCP client
  else Standard MCP
    H->>M: Model or user requests get_context
  end
  M->>P: Read active owned version
  P-->>M: Committed version
  M-->>H: Context for the tool or hook to present
  Note over H: Check receipt and expiry, use host defaults if absent
```

### 2. Claude Code with a thin opt-in adapter

Prove direct tool use first with a user-scoped HTTP setup. The documented command shape is `claude mcp add --transport http persona-os --scope user https://persona.example/mcp`. Add the demo Authorization through verified user-local credential configuration. Configure an environment-backed header or approved local header helper if the installed build supports it. Keep the secret out of shell history, repo config, hook payloads and logs. Check `/mcp` or `claude mcp get persona-os` with redacted output. Uninstall explicitly with `claude mcp remove persona-os --scope user` and revoke the connection in the dashboard. [Claude Code MCP setup and scopes](https://code.claude.com/docs/en/mcp.md)

Then test a user-approved `SessionStart` hook for startup, resume and compact. Prefer the documented `mcp_tool` hook when its returned context arrives in time. Otherwise use a short local command wrapping the official MCP client to fetch the same tool and emit vetted bounded guidance via `additionalContext`. A `PostModelSwitch` command refreshes the persona for the next request when supported. Claude documents a race if the hook takes longer than five seconds after prompt submission and no event for some single-turn fallback models. Use a short deadline and record misses. If needed, `UserPromptSubmit` is a synchronous pre-inference fallback on supported builds. It can work from event and version state without transmitting prompt text. Ignore transcript paths and response fields unless a separate, explicit feedback capability authorizes a bounded excerpt. No passive transcript collection. [Claude lifecycle and post-model switch hooks](https://code.claude.com/docs/en/hooks.md#postmodelswitch)

```mermaid
sequenceDiagram
  participant H as Claude Code
  participant A as Approved refresh hook
  participant M as Persona OS MCP
  H->>A: PostModelSwitch or supported resume event
  A->>M: get_context with scoped credential
  alt Current envelope arrives before hook deadline
    M-->>A: Current persona and policy versions
    A-->>H: Additional bounded context for a later inference
  else Timeout, revocation or stale request
    A-->>H: No loaded-context claim, retain host defaults
  end
```

Keep the adapter declarative or a thin executable that validates the envelope and forwards only safe guidance. No shared harness abstraction until two implementations exhibit real shared needs. Provide versioned, opt-in config snippets, exact user-config destinations verified per platform, a short test and explicit uninstall/rotation instructions. An optional stdio bridge uses the same remote MCP authorization and forwards only supported tools, with protocol stdout separated from diagnostics. It carries no DB or policy code. For ACP, try the user's agent-native MCP config if forwarding lacks a required transport or credential behavior.

### 3. Controlled inference for research

The evaluation runner injects the compiled envelope at a controlled point in the request and can inspect the output it receives. It uses the same core and policy and accepts synthetic fixtures by default. This enables measurement and scoped output validation during evaluation. The remote MCP server and ordinary clients work without it. [Evaluation design](EVALUATION.md)

## Lifecycle promises and test evidence

- **Canonical state.** New retrievals across editors, models, host restarts, new project sessions, resume and devices with separately authorized connections read the same owned active persona. The transport session holds no persona.
- **Refresh.** Include persona, policy and schema versions and an expiry, initially five minutes. Each P0 retrieval reads fresh state. Approved edits are visible on the next authorized retrieval. A host's existing conversation may still contain an earlier envelope. For unobservable lifecycle events rely on the static retrieval rule or user action. Revalidate project scope on every relevant call.
- **Fallback.** If the host has no registered feature, the server is unreachable, the token was revoked, or the client cannot parse the schema, report a bounded unavailable or offline state and avoid presenting expired data as freshly loaded. Separate tool availability, successful retrieval, pre-inference observation and response adherence in evidence.
- **Mandatory experiment.** Pin the Zed and Claude Code builds and record protocol era, applicable transport/Auth features, discovery, call and error behavior. Verify fresh sessions, editor restart, same/different device or host, revoke, current-vs-stale version, resume, compaction and model switch as applicable. Run native Zed and at least one ACP path with synthetic data. If native Zed remote transport fails, try the scoped stdio bridge before moving the demo off Zed.

## Local setup and observed compatibility

Use the dashboard's Connections tab to issue a separate 24-hour credential for each host. Install the [local retrieval and disagreement rule](../apps/server/integrations/AGENT_RULES.md) in a personal instructions file. Remove the local server configuration and revoke its credential when finished. Revocation is checked on each new request.

For Zed, add a remote MCP server with `context_servers.persona-os.url` and `context_servers.persona-os.headers.Authorization` in personal settings. The following values are placeholders.

```json
{
  "context_servers": {
    "persona-os": {
      "url": "https://persona.example/mcp",
      "headers": { "Authorization": "Bearer <PERSONAL_CREDENTIAL>" }
    }
  }
}
```

For Claude Code, use a user-scoped Streamable HTTP connection and keep its Authorization header in the local host configuration. `claude mcp list` shows connection status. `claude mcp remove persona-os --scope user` removes the installation. The local hook command is opt-in. Set `PERSONA_MCP_URL` and `PERSONA_MCP_TOKEN` in the local launching environment, then configure `SessionStart` to execute the command below. Supported `PostModelSwitch` hooks can invoke it with `PostModelSwitch` instead. Set the command timeout to at least 4 seconds. Remove the corresponding hook entries to uninstall.

```sh
pnpm --dir /absolute/path/to/persona-os --filter @persona-os/server --silent persona:hook SessionStart
```

The hook sends a structured coding category only. It checks the returned schema and expiry and emits empty hook output when the request fails or the credential is unavailable.

The official SDK reached modern discovery and tool calls over real loopback HTTP at revision 2026-07-28, with explicit version negotiation enabled in the v2 client. A legacy fixture initialized, listed, and called at 2025-11-25 on the same Fastify endpoint. The Node adapter owns the raw reply after Fastify validates ingress, parses the body, and copies response headers. Claude Code 2.1.337 reported the synthetic loopback connection as connected. The local `SessionStart` helper retrieved Version 1 in a separate invocation. Those checks establish transport and hook output. Fresh model-driven calls, resume, compaction, model switches, and ACP forwarding still require a configured inference session.

## OAuth compatibility spike

A disposable project pinned Better Auth, Core, MCP, CIMD, and OAuth Provider to 1.7.29 with Better Call 1.4.5. Leaving OAuth Provider unpinned selected 1.7.30 and produced a peer conflict with the fixed Better Auth 1.7.29 version.

The inert [spike fixture](../apps/server/integrations/oauth-spike.mjs) verified browser sign-up and sign-out, protected resource metadata at `/.well-known/oauth-protected-resource/mcp`, a CIMD-backed S256 authorization code, state round-trip, rejection of an unregistered redirect and wrong verifier, and audience and scope enforcement. A fixture-only exact metadata URL allowlist supplied validated synthetic metadata. Public deployment needs a real bounded transport that pins a permitted public address and refuses redirects.

The schema adds `jwks`, `oauthClient`, `oauthResource`, `oauthClientResource`, `oauthRefreshToken`, `oauthAccessToken`, `oauthConsent` and `oauthClientAssertion`. Generate and verify the Drizzle migration against the upgraded package set, then add login and consent pages and publish the well-known endpoints through the deployment proxy. The tested signed access token stayed accepted after the revoke endpoint returned `unsupported_token_type`. Choose revocable access credentials or explicitly bounded JWT lifetimes before a public release. The repository continues using the pre-issued demo credential.
