---
format_version: 1
id: ADR-0007
status: accepted
created: 2026-11-19
accepted: 2026-11-19
scope: product/model-provider
supersedes: ADR-0006
---

# Spend the Vertex credit on bank verification first, then run AYC on Claude Haiku 5.5

## Decision

The owner chose to use the $300 Vertex credit (ends about 2026-11-30) until it is spent, starting with whole-bank verification (PLAN-0001 W-002), and then to decide what else to spend it on. Gemini 3.8 Flash and Gemini 3.1 Pro Preview are the two solvers. When the credit is used up, the app's model is Claude Haiku 5.5 through the Claude API, funded by the owner's recurring $100 monthly credit. Vertex usage is then archived: the Vertex provider stays in the code but is no longer the default.

## Problem

ADR-0001 assumed about $20 of Vertex credit and Gemini as the only model route. The credit is larger and expires within days, and the app needs a model route that outlasts it.

## Drivers

- The credit expires about 2026-11-30; unspent credit has no value.
- Verification outputs are repository artifacts and outlast the credit.
- Benchmark on 60 blind-solved MCQs with stimuli (docs/handoff/rounds/2026-11-19-vertex-model-bench/): every thinking Gemini model matched the key on all 60; 3.8 Flash costs about $1 per 1,000 items against about $4.3 for 3.1 Pro. The sample cannot rank them.
- Prices are third-party listings, not verified.
- Claude on Vertex returns 429 for this project.

## Considered alternatives

- Claude models on Vertex: unusable now, quota is effectively zero.
- Other Vertex models (Grok 4.20): 73% to 75% agreement on a run that omitted stimuli, not competitive.
- Spend everything now: verification costs far less than $300, so the rest needs a decision once its results are in.

## Consequences

- ADR-0001's phase order is relaxed only for W-002, which runs before Phase 0 closes.
- PLAN-0001's $20 and Gemini-only constraints are replaced by this Decision.
- AYC needs an Anthropic provider for the tutor and FRQ grader (PLAN-0003) and an API key from the owner.

## Confirmation

- The grader eval on Haiku 5.5 is recorded in docs/tutor.md next to the Gemini result.
- Vertex spend in the credit window is recorded in the repository.

## Revisit when

The owner gets a new Vertex credit, or Haiku 5.5 grades FRQs worse than the Gemini result.
