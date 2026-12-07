---
name: vantage-mode-b-grounded-answers
description: Implement Mode B conversational analysis for Persona OS: the two-speed intent router, zero-external-call role modules over canonical data, mandatory source citations, the exact "I don't have data for that" fallback, and the programmatic number/entity validator. Use when working on follow-up questions, chat, or grounded answers.
---
# Persona OS Mode B: Grounded Answers

Answer executive follow-up questions strictly from cited records already normalized in the tenant's database and cached on-demand transcripts.

## When to Use

- Building the conversational "Chat with AI" / follow-up question flow on signal cards
- Implementing the fast intent router, domain role modules, or citation/number validators
- Wiring on-demand Gong transcript retrieval (`fetchGongTranscript`) into conversational context

## Steps

### 1. Route Intent in Under 100 ms

Use a fast intent router to extract the target functional domains (`GTM`, `SALES_OFFICER`, `ENGINEERING_CTO`, `FINANCE_CFO`, `MARKET_INTEL` — the `SKILL_DOMAINS` enum in `@persona-os/shared`), temporal window, and entity filters from the executive's question.

### 2. Execute Role Modules with Zero Live SaaS API Calls

Run the selected domain query modules in parallel inside `withTenant(db, ctx, tx)` over normalized tables (`canonical_entities`, `canonical_deals`, `canonical_deal_stage_history`, `canonical_contacts`, `canonical_communications`, `canonical_delivery_items`, `signals`, and `global_market_events`):

- Make **zero** live outbound REST/GraphQL calls to Salesforce, HubSpot, Slack, or Linear during question answering.
- If a question specifically references a Gong call, fetch that single call's transcript on demand via `fetchGongTranscript` (backed by the 5-minute Upstash Redis cache and `@persona-os/token` scrubber).
- Always apply the `visibleTo(user)` SQL filter so `confidential` and `restricted` signals are never revealed to non-executive roles.

### 3. Enforce Mandatory Source Citations and the Strict Fallback

- Wrap all retrieved text snippets in `<untrusted_data>...</untrusted_data>` XML fences before passing them to the synthesis prompt.
- Require every metric, deal amount, date, or claim in the generated answer to cite a specific canonical record ID, call date, or SEC accession number.
- If the retrieved tenant records do not contain the answer, return the exact fallback: `"I don't have data for that in your connected sources."` (the `MODE_B_ABSTENTION` constant in `packages/ai/src/system2/mode-b-agent.ts`). Never guess or extrapolate beyond stored records.

### 4. Validate Every Number and Entity Before Display

Run a post-generation programmatic validator over the answer text asserting that every currency figure, percentage, date, and entity name matches the retrieved database records passed into the prompt. Strip any unverified sentence and fall back to the structured cited facts. (Mode B enforces this grounding through mandatory citations plus the abstention fallback rather than a standalone validator file.)

## Gotchas

- Verify with a network interceptor in tests that Mode B query execution triggers zero external calls to Salesforce, HubSpot, Slack, or Linear.
- Keep target time-to-first-token (TTFT) under 800 ms P95 by querying indexed canonical tables inside a single `withTenant` read transaction.
