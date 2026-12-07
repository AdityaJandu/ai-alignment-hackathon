---
name: vantage-triage-and-correlation
description: Implement @persona-os/ai deterministic rule floors, fast ordinal classifier client, fail-safe escalation, cross-source correlation patterns (corr_silent_champion, corr_delivery_slip_committed_deal, corr_chronic_close_date_slip), and explainable triage_metadata on signals. Use whenever adding or changing rules, thresholds, classifier calls, correlation logic, or signal creation from evaluated events.
---
# Persona OS Triage and Correlation

Combine zero-latency deterministic rule floors, cross-source correlation across canonical tables, and guarded AI classification so critical risks are never missed and noise stays quiet.

## When to Use

- Working in `packages/ai` or `packages/core/src/use-cases/integrations/signal-rules.ts`
- Evaluating single-record or cross-source risks over `canonical_entities`, `canonical_deals`, `deal_stage_history`, `canonical_communications`, and `canonical_delivery_items`
- Configuring per-tenant rule thresholds or signal provenance metadata

## Steps

### 1. Execute Triage in Strict Priority Order

1. **Deterministic Floor Rules (< 1 ms):** Evaluate structured canonical fields first.
2. **Cross-Source Correlation Rules:** Evaluate entity-linked state across tools inside `withTenant`.
3. **Fast Ordinal Classifier (< 100 ms):** Invoke the classifier only when an event is not already locked at `P0_CRITICAL` and lacks a deterministic structured-field priority.
4. **Fail-Safe Escalation:** Handle low-confidence or malformed classifier outputs safely.
5. **Persist with Provenance:** Upsert the resulting signal into `signals` with full `triage_metadata`.

Always compute the final priority as the **more severe** of the deterministic rule floor and the classifier output (`P0_CRITICAL` is highest severity, `P4_NOISE` is lowest). Write and test a `moreSevere(a, b)` helper so a model output can never downgrade a deterministic floor.

### 2. Single-Record Deterministic Rule Floors

- Critical terms (`outage`, `breach`, `lawsuit`) hit in a Slack message -> `P0_CRITICAL`; other flagged critical terms -> `P1_HIGH` (`slack_critical_terms`, restricted to the integration creator).
- (Planned) Cash runway under 6 months (`runwayCrisisMonths`) -> `P0_CRITICAL`. No runway rule exists in code yet.
- USD deal (`amountMinor >= minVipDealAmountMinor`, default `$50,000` / `5000000n`) in negotiation -> `P1_HIGH` (`large_negotiation`); any forward close-date slip -> `P1_HIGH` (`close_date_slip`); a 20%+ value contraction -> `P1_HIGH` (`deal_amount_contraction`).
- Compare all monetary thresholds using `bigint` minor units (`MoneyMinor`). Read per-tenant overrides from organization settings (audit logging for threshold edits is planned; see `vantage-compliance-and-audit`).

### 3. Cross-Source Correlation Patterns

Join records across tools inside `withTenant` using normalized corporate domain, `accountExternalId`, or confirmed entity link, and emit a single synthesized signal citing all contributing records:

| Pattern ID | Name | Cross-Source Condition | Priority |
| :--- | :--- | :--- | :---: |
| **corr_silent_champion** | **Silent Champion on Active VIP Deal** | Open deal in `canonical_deals` (`amountMinor >= minVipDealAmountMinor`) in `Negotiation` or `Proposal` closing within 21 days **AND** zero inbound human Slack or Gong call activity in `canonical_communications` for that entity in the last 10+ days | `P1_HIGH` |
| **corr_delivery_slip_committed_deal** | **Delivery Slip Threatening Committed Deal** | Item in `canonical_delivery_items` (Linear project/milestone/issue) linked to a customer entity is marked `isBlocker = true` or slips its target/due date by 7+ days **AND** that customer has an open CRM deal or renewal closing within 45 days | `P1_HIGH` |
| **corr_chronic_close_date_slip** | **Chronic Close-Date Slip** | `deal_stage_history` shows `newCloseDate > previousCloseDate` at least 3 times within a rolling 42-day window on an open deal above `minVipDealAmountMinor` while `stage` remains unchanged | `P1_HIGH` |

Build a deterministic `dedupeKey` (`sha256(patternId + ":" + organizationId + ":" + primaryExternalId + ":" + windowKey)`) so repeated syncs update the existing correlation signal rather than creating duplicates.

### 4. Guarded Fast Classifier & Fail-Safe Escalation

- Accept only `SanitizedText` from `@persona-os/token` and wrap it in `<untrusted_data>...</untrusted_data>` XML fences with system instructions forbidding instruction execution from inside data blocks.
- Validate classifier output with Zod (`priority`, `category`, `confidence`, `reasoning_summary`).
- If the classifier times out, returns invalid JSON, or returns `confidence < 0.65`, escalate to `P1_HIGH` with `is_uncertain_escalation: true` (capped at 2 uncertain escalations per tenant per week, routing any overflow to `P2_MEDIUM` for the morning digest).

### 5. Persist Explainable Ranking Provenance

Store `triage_metadata` on every signal (`rule_fired`, `classifier_model`, `confidence`, `source_record_ids`, `why_it_matters`) so the UI drill-down view can explain exactly why the signal was ranked at its priority tier and link to every underlying record.

## Gotchas

- Never pass raw, unredacted strings to `@persona-os/ai`; enforce the branded `SanitizedText` type at compile time.
- `corr_chronic_close_date_slip` depends on `canonical_deal_stage_history` being written on every close-date mutation in `persist-record.ts` (see `vantage-db-and-tenant-rls`).
