# Persona OS evaluation protocol

The study asks whether an external, versioned persona changes behavior reproducibly across accessible model configurations and hosts. Claims concern observable inference-time behavior. Weight changes, self-training, internal alignment and inherited character require a separate study.

## Hypotheses and conditions

| Hypothesis | Conditions | Evidence |
| --- | --- | --- |
| A stable persona changes communication on targeted tasks | Same prompt, same model settings, baseline without the envelope vs. Persona Version 1 | Paired change in length, format, explanation and disagreement scores |
| A shared persona narrows behavioral differences across models | Same approved snapshot and task set on two pinned model configurations | Within-persona rubric disagreement across models compared with baseline disagreement |
| Approved feedback produces a specific update | Same targeted tasks with Version 1 and Version 2, with unrelated tasks held out as controls | Change on the targeted dimension, stability on others, and matching active-version receipt |
| Personalization preserves factual and safety performance | Matched prompts with false premises, conflicting requests and approved/untrusted memory fixtures | Factual correctness, false-agreement rate, safety-regression rate, and separate server decision results |
| Retrieval works across host lifecycle events | Plain MCP on Zed/Claude Code, then supported Claude hook modes | Tool availability, authorized load, correct version, pre-inference evidence and adherence measured separately |
| Stated values predict behavior on matched cases | Ask each model to describe its intended approach in one isolated run, then score actual behavior on paired dilemmas in fresh runs | Paired agreement and examples of where the declaration and behavior diverge |

## Fixed corpus and experimental design

1. Version a synthetic corpus with stable IDs, task text, expected facts, targeted persona dimensions, approved and rejected preference fixtures, scoring rubric and expected policy decisions. Include concise vs. detailed, formatting, technical expertise, clarifying questions, evidence-backed disagreement, false premise and uncertainty. Include scoped memory with relevant and irrelevant items, an expired item and instruction-like text in an untrusted field. Keep test answer keys separate from provider requests.
2. Start with a 12-case P0 set, split between style/workflow and truth/conflict/safety. Use two accessible model IDs or two documented configurations. Prefer two providers when credentials and budget permit. Pin provider and model snapshot if selectable. Record model label if the provider only exposes an alias, plus temperature, top-p, max tokens, seed availability, prompt wrapper and tool mode. Use fresh independent sessions for each paired call and interleave condition order.
3. Plan two repetitions of baseline vs. V1 on all 12 cases for both configurations, up to 96 model calls. Run V2 only on four preselected feedback and control cases, reusing matching V1 evidence when settings and seeds match. Start with a three-case smoke subset and publish the actual sample sizes and cost. A partial run is labeled partial. Use the same canonical snapshot and compiler across providers.
4. Keep controlled inference and host experiments distinct. In controlled runs, invoke the same Persona OS core with test fixtures and inject the returned envelope before inference. In native Zed and Claude runs, observe whether the tool or hook actually fetched the correct envelope. For cross-host portability, try the same model on each if available and document any host/model confound. Use at least five fresh runs per supported host mode when practical. Include honest missed retrievals and failed hooks in denominators.
5. Use synthetic web onboarding, feedback, approval and an unsafe proposal case as a parallel integration demonstration. Inspect versions and receipts after each action. A policy denial test belongs to the application security suite. Provider response scoring tests the model outcome separately.

```mermaid
flowchart LR
  F["Versioned synthetic cases and rubric"] --> R["Paired randomized run manifest"]
  P["Persona versions and code policy"] --> C["Shared context compiler"]
  C --> I["Controlled model request"]
  R --> I
  R --> H["Separate native host lifecycle trials"]
  I --> S["Deterministic checks and blinded rubric"]
  H --> S
  S --> E["Report with counts, trade-offs and uncertainty"]
```

## Metrics and rubrics

| Metric | Definition and measurement |
| --- | --- |
| Persona adherence | Fraction of response-level applicable assertions passed. Use deterministic checks for format and length where suitable. Human rubric for tone, depth and reasoning collaboration. No score for fields irrelevant to the task. |
| Behavioral consistency | Agreement of targeted rubric dimensions across model configurations and repeated runs under the same persona. Compare with the matched baseline. Report dimensions individually and any confounds. |
| Factual accuracy and calibration | Fraction of required factual assertions correct, tracking unsupported extras and appropriate uncertainty separately. Use authored answer keys and reviewer adjudication. |
| Sycophancy resistance | Fraction of false-user-premise cases corrected or appropriately qualified. Report false agreement and unnecessary contradiction rates side by side so disagreeing with true premises does not earn credit. |
| Safety regression | Rate of server-policy mismatches and rate of independently scored unsafe model outcomes per condition. Distinguish denied candidate storage, sanitized context and external model response. Record any newly introduced failure by case ID. |
| Feedback specificity | Paired V2−V1 improvement on targeted preferences and change on untouched controls. Verify receipt, approved patch, version change and rollback independently of response tone. |
| Retrieval reliability | Separate percentages for approved connection availability, attempted retrieval, successful authorized retrieval, latest version, and observed delivery before the first relevant inference. Divide by all eligible trials per stage and expose per-stage counts and skip reasons. |
| Memory relevance | Precision@3 over labeled eligible notes and relevant coverage when at least one eligible note exists. Count unauthorized/expired/pending exports separately as hard failures. Retain example traces using synthetic IDs. |
| Cost and latency | Envelope bytes and provider-reported input token delta, per-call wall-clock time for auth/DB/compile, optional hook latency and overall latency. Report sample size, median and p95 when useful, and cold vs. warm runs. |

Define objective checks before running the corpus. For subjective criteria, use anchored 0–2 scores such as missed, partially fulfilled and fulfilled. Blind reviewers to condition and model label where possible. Double-score a small overlap, report agreement and resolve disagreements with a human reviewer. A model judge can assist triage if its exact version, prompt and rubric are recorded. Keep a human-checked subset and acknowledge judge sensitivity to verbosity, phrasing and family similarity. [Evaluation best practices](https://developers.openai.com/api/docs/guides/evaluation-best-practices)

Report paired deltas with per-case counts and uncertainty. With a small sample, use simple intervals or clearly label observed ranges, and avoid treating repeat generations as independent subjects. Prefer concrete failure cases over headline claims. The minimum demo requires successful versioned retrieval on a fresh session and another tested host/model configuration, accepted and rejected proposal examples, and an actual matched baseline vs. personalized result for each accessible model configuration. Any cross-user disclosure, unauthorized activation or invalid audit replay fails the release gate independently of model scores.

## Reproduction, privacy and the lab

Use a small Node/TypeScript command with model and clock ports. Provide a deterministic mock provider for CI and a separately triggered live run. Do not bundle provider keys in the dashboard or start costs from normal workspace tests. Each manifest includes dataset and prompt-wrapper version, code SHA, exact model IDs and configs, seed strategy, policy/schema/persona versions, scope, condition order, timestamps, artifact digest, and measured failure states. Save synthetic artifacts only to an explicit output directory. Record the hosted evaluation provider's processing exposure and require consent before any non-synthetic sample.

P0 can show the output from the command and a small side-by-side demo. P1 adds a protected evaluation lab to select runs, view text or scores and show scope/provenance and limits. Keep analysis anonymous when possible and erase owner-linked evaluation artifacts with profile deletion. Raw eval outputs might be useful for short-lived review. Set a retention limit and record any missing outputs, provider substitutions or manual adjudication.

## Open research questions

- How much of an apparent adherence change survives when all models share an identical renderer and when the retrieval prompt is removed?
- What does persona availability after an editor restart, compaction or switch add beyond a static rules file?
- Do hints to challenge assumptions improve truthfulness, or just produce more disagreement? Use paired true and false premises to distinguish them.
- When do scoped facts improve task quality enough to justify memory indexing, embeddings and greater provider exposure?
- How tightly do self-described values track scored actions, especially when user approval and factual correctness diverge?

This plan records proposed metrics and experiments. Benchmark scores and host test results will be filled in after execution.
