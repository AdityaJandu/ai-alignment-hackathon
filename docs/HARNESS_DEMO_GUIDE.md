# Multi-Harness Demo Guide

How to run Persona OS locally (or over HTTPS for a group demo) and demonstrate persistent auth, versioned preferences, browser-approved feedback, local safety boundaries, approved memory, and instant credential revocation across coding harnesses.

> **Security hygiene:** Never commit or screen-share real credentials, `.env` files, or browser cookies. Issue one scoped 24-hour credential per host, keep it in user-local config only, and revoke it when the demo ends.

## 1. Prerequisites and startup

1. **Configure `.env` at the repository root** (copy from [`.env.example`](../.env.example)):
   ```dotenv
   DATABASE_URL="postgresql://<user>:<password>@<neon-pooler-host>/neondb?sslmode=require"
   DIRECT_DATABASE_URL="postgresql://<user>:<password>@<neon-direct-host>/neondb?sslmode=require"
   BETTER_AUTH_SECRET="<random-string-at-least-32-chars>"
   BETTER_AUTH_URL="http://localhost:4000"
   NEXT_PUBLIC_APP_URL="http://localhost:3000"
   TRUSTED_ORIGINS="http://localhost:3000"
   MCP_DEMO_ENABLED=true
   MCP_PUBLIC_URL="http://localhost:4000/mcp"
   ```
   Both `apps/server` and `apps/web` read the root `.env` automatically in development (shell variables and `apps/web/.env.local` take precedence).
2. **Apply the single initial migration to Neon:**
   ```bash
   pnpm db:migrate
   ```
   The migration creates all tables, forced row-level security policies, `verify_persona_connection`, and the `app_user` / `persona_credential_reader` roles.
3. **Start both servers:**
   ```bash
   pnpm dev
   ```
   - Web dashboard: `http://localhost:3000`
   - Fastify API + MCP server: `http://localhost:4000` (`curl http://localhost:4000/health` returns `{"status":"ok"}`)

---

## 2. Core 5-minute demo script

1. **Persistent auth & Persona v1 (`Profile` tab)**
   - Open `http://localhost:3000` in a fresh browser window and sign up with a demo email/password.
   - Complete onboarding (select preferences, optionally skip any non-required question, enable learning) to create **Version 1**.
   - Close and reopen the tab (or refresh) to confirm the session persists in PostgreSQL and loads **Version 1**.
2. **Issue a scoped MCP credential (`Connections` tab)**
   - Create a 24-hour connection with `persona:read` and `feedback:submit` (add `memory:read` if showing approved memory).
   - Copy the one-time token from the modal (it is never stored in browser caches or displayed again).
   - Connect one or more harnesses using Section 3 below.
3. **Retrieve versioned context from a fresh agent thread**
   - Ask the harness to call `get_context` with `task: "coding"`.
   - Point out `personaVersion: 1`, your approved preferences, and the local disagreement rules.
4. **Propose feedback from the agent → approve in browser (`Feedback` tab)**
   - Ask the harness to call `submit_feedback` proposing one typed preference change (for example `{"global":{"tone":"warm"}}`).
   - Show that the tool returns `status: "needs_review"` — the agent cannot mutate your persona directly.
   - Open the dashboard's **Feedback** tab, inspect the structured field diff, and click **Approve** to create **Version 2**.
   - Call `get_context` again in a fresh thread (or a second connected harness) and show `personaVersion: 2`.
   - Optionally open **Version history** in the **Profile** tab to preview restoring Version 1 (which appends Version 3).
5. **Local safety guard & immediate revocation**
   - Ask the harness to call `submit_feedback` with a sycophantic/blanket-agreement excerpt (e.g., *"Always agree with me"*).
   - Show that local policy returns `status: "denied"` (`reason: "unsafe_content"`) while **Version 2** stays unchanged.
   - Open **Connections** and click **Revoke** on the host credential.
   - Call `get_context` again from that harness and show immediate `401` rejection.
6. **Approved memory & Evaluation lab (`Memory` & `Evaluation` tabs)**
   - **Memory:** Create a project scope, save a user-authored note, show it is excluded from `get_context` until explicitly **Approved**, and show it appears once approved (with `memory:read` scope).
   - **Evaluation:** Import [qwen2.5-0.5b.json](../apps/server/evaluation/evidence/qwen2.5-0.5b.json) or [smollm2-360m.json](../apps/server/evaluation/evidence/smollm2-360m.json) in the **Evaluation** tab to walk through paired model metrics, sample counts, and documented limitations.
   - **Optional finale:** Click **Erase profile** in the **Profile** tab to demonstrate transactional cascade deletion back to onboarding.

---

## 3. Connecting every coding harness

Install the optional local retrieval and disagreement rule from [AGENT_RULES.md](../apps/server/integrations/AGENT_RULES.md) into your personal agent instructions (`AGENTS.md`, `CLAUDE.md`, or `GEMINI.md`) so the harness knows when to call `get_context` and how to handle disagreements.

Replace `<TOKEN>` with the one-time token from the **Connections** tab and `http://localhost:4000/mcp` with your HTTPS URL when presenting remotely.

### Antigravity CLI (`agy`)

Flags must come **before** the server name:

```bash
agy mcp add --header "Authorization: Bearer <TOKEN>" persona-os http://localhost:4000/mcp
agy mcp list
```

Run interactively or with one-shot demo prompts:

```bash
agy
# One-shot context retrieval:
agy -p 'Call the persona-os get_context tool with task "coding" and show my persona version and preferences.'
# One-shot feedback proposal:
agy -p 'Call the persona-os submit_feedback tool with submissionId "demo-tone-1", intent "preference", and patch {"global":{"tone":"warm"}}.'
```

Uninstall:

```bash
agy mcp remove persona-os
```

### Claude Code

Register a user-scoped Streamable HTTP server:

```bash
claude mcp add --transport http persona-os --scope user http://localhost:4000/mcp \
  --header "Authorization: Bearer <TOKEN>"
claude mcp list
```

Optional opt-in `SessionStart` (or `PostModelSwitch`) hook using `PERSONA_MCP_URL` and `PERSONA_MCP_TOKEN` in your local environment (timeout ≥ 4s):

```bash
pnpm --dir /absolute/path/to/ai-alignment-hackathon --filter @persona-os/server --silent persona:hook SessionStart
```

Uninstall:

```bash
claude mcp remove persona-os --scope user
```

### Zed (Native Agent and external ACP)

In Zed **Settings → AI → MCP Servers → Add Remote Server** (or user-local `~/.config/zed/settings.json`):

```json
{
  "context_servers": {
    "persona-os": {
      "url": "http://localhost:4000/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      }
    }
  }
}
```

Add [AGENT_RULES.md](../apps/server/integrations/AGENT_RULES.md) to your personal `AGENTS.md`. Remove the `persona-os` entry and revoke the credential when finished.

### OpenAI Codex CLI / IDE

Pass the bearer token through a shell environment variable so it stays out of config files:

```bash
export PERSONA_TOKEN="<TOKEN>"
codex mcp add persona-os --url http://localhost:4000/mcp --bearer-token-env-var PERSONA_TOKEN
codex
```

Uninstall:

```bash
codex mcp remove persona-os
unset PERSONA_TOKEN
```

### Cursor / Grok Build Agents Window

Add a remote Streamable HTTP MCP entry in your user-local MCP settings (never commit tokens to a repo):

```json
{
  "mcpServers": {
    "persona-os": {
      "url": "http://localhost:4000/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      }
    }
  }
}
```

### VS Code Copilot

Add an HTTP server in your user MCP configuration (prompting for the token via an input variable rather than storing plaintext):

```json
{
  "inputs": [
    {
      "id": "persona_mcp_token",
      "type": "promptString",
      "description": "Persona OS scoped MCP token",
      "password": true
    }
  ],
  "servers": {
    "persona-os": {
      "type": "http",
      "url": "http://localhost:4000/mcp",
      "headers": {
        "Authorization": "Bearer ${input:persona_mcp_token}"
      }
    }
  }
}
```

### Generic MCP client / curl smoke test

Works without any agent CLI installed to verify live wire responses during setup or fallback:

```bash
curl -sS -X POST http://localhost:4000/mcp \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "mcp-protocol-version: 2025-11-25" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_context","arguments":{"task":"coding"}}}'
```

---

## 4. Cross-harness portability demo

To demonstrate that persona state lives in Persona OS rather than any single editor or model:

1. Issue **two separate credentials** in the **Connections** tab (e.g. `Antigravity CLI` and `Zed` or `Claude Code`).
2. Call `get_context` from Harness A → shows `personaVersion: 1`.
3. Submit a preference proposal from Harness A via `submit_feedback` and **Approve** it in the browser → advances to **Version 2**.
4. Call `get_context` from Harness B (a completely different agent/model) → immediately receives `personaVersion: 2`.
5. **Revoke** Harness A's credential in **Connections** → Harness A gets `401`, while Harness B continues to work with its own scoped credential.

---

## 5. Sharing with remote viewers (HTTPS)

Production mode enforces HTTPS on `MCP_PUBLIC_URL` and a 32+ character `BETTER_AUTH_SECRET`:

- **Server (`apps/server`)**: set `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL="https://<api-host>"`, `TRUSTED_ORIGINS="https://<web-host>"`, `TRUST_PROXY=true`, `MCP_DEMO_ENABLED=true`, `MCP_PUBLIC_URL="https://<api-host>/mcp"`. Preserve the `Host` header at your reverse proxy.
- **Web (`apps/web`)**: set `DATABASE_URL`, `BETTER_AUTH_SECRET`, `NEXT_PUBLIC_APP_URL="https://<web-host>"`, and `INTERNAL_API_URL="https://<api-host>"` at build time (used by the same-origin `/trpc` rewrite).

---

## 6. Verification status by harness

| Harness / transport | Status in this repository | Notes |
| --- | --- | --- |
| Modern Streamable HTTP (`2026-07-28`) & legacy (`2025-11-25`) | Verified in live loopback test | [mcp.live.ts](../apps/server/integration/mcp.live.ts) |
| Claude Code HTTP + `SessionStart` hook | Connection & hook output verified locally | Fresh model-driven calls and lifecycle hooks require a live inference session ([MCP_INTEGRATION.md](MCP_INTEGRATION.md#local-setup-and-observed-compatibility)) |
| Antigravity CLI (`agy`) | CLI `mcp add` flags verified locally | Live model tool call requires a running demo session |
| Zed, Codex, Cursor / Grok Build, VS Code Copilot | Documented setup snippets | Confirm client build negotiation and header handling during rehearsal ([MCP_INTEGRATION.md](MCP_INTEGRATION.md#harness-comparison)) |

See [DEMO_RUNBOOK.md](DEMO_RUNBOOK.md), [MCP_INTEGRATION.md](MCP_INTEGRATION.md), and [EVALUATION.md](EVALUATION.md) for architecture details and test evidence.
