# Vertex AI usage archive, 2026-12-11

Record of the Vertex AI credit window before AYC switched its default tutor and FRQ
grader engine to Claude Haiku 5.5 (`anthropic`, PLAN-0003 W-002). The Vertex provider
remains in the codebase behind explicit configuration (archived; see
[`docs/tutor.md`](../../../tutor.md#re-enabling-vertex-archived)).

## Credit window

- **Credit size:** $300 Google Cloud Vertex AI credit, ending about 2026-11-30
  (per [`0007-vertex-credit-window-then-haiku.md`](../../../decisions/0007-vertex-credit-window-then-haiku.md)).
- **Google Cloud project:** `claude-code-507316` (global endpoint). Another project on
  the same billing account (`piii-507316`) answered one probe call and was not used
  for the workload.

## What was run and recorded spend

Figures below come only from the existing round records in this repository.

| Work | Scope | Models used | Recorded spend | Notes |
| --- | --- | --- | --- | --- |
| Model benchmark and probes | 60 MCQs (15 per course, with stimuli) plus earlier no-stimulus run and probes | `gemini-3.8-flash`, `gemini-3.5-flash`, `gemini-3.1-pro-preview`, `gemini-3.6-flash`, `gemini-3.7-flash`, `gemini-3.1-flash-lite`, `gemini-3.5-flash-lite`; earlier no-stimulus run also ran `xai/grok-4.20-non-reasoning` and `xai/grok-4.20-reasoning` | About $1 | Benchmark and probes combined; per-probe breakdown is not recorded in the repo |
| MCQ pilot (`pilot/`) | 100 MCQs, 2 passes (50 deliberately wrong keys, 50 clean) | `gemini-3.1-pro-preview`, `gemini-3.8-flash` | $1.07 ($1.0738 in `report.json`) | 50 of 50 corrupted caught; 0 of 50 false flags |
| Full MCQ run (`full/`) | 938 of 2,278 MCQs solved, 2 passes each (shuffled options on pass 2) | `gemini-3.1-pro-preview`, `gemini-3.8-flash` | $10.23 | 937 agree with the key everywhere; 1 split (`calculus-bc-1.4-q12`, Pro chose C on shuffled pass); stopped by 403 |
| FRQ verification (`frq/`) | 375 of 594 FRQs answered and graded against the rubric | `gemini-3.1-pro-preview` (solver); product grader on Vertex | $14.86 ($14.8598 in `report.json`) | 12 flagged (10 biology, 2 calculus-bc), 15 of 1,558 rubric rows lost; 219 calls failed with 403; counts a flat $0.01/grade because `gradeFrq` reports no token usage |
| Grader evaluation (2026-11-19) | 20 golden FRQ responses, 82 criteria | `gemini-3.8-flash` | Not recorded separately | 82 of 82 exact (100%), 82 of 82 within 1 point (recorded in `docs/tutor.md`) |

**Recorded total in repository:** about $27 of the $300 credit ($10.23 + $14.86 +
$1.07 + about $1).

> **Authoritative total spend:** The repository only records about $27 (and the FRQ
> verification figure uses a flat $0.01/grade estimate where `gradeFrq` did not report
> token counts). Any remaining credit spend (such as interactive tutor/grader use or
> unrecorded probes) is not tracked in the repository. The authoritative total spend
> is in the Google Cloud billing console and needs the owner to confirm.

## Models tried on Vertex

- **Thinking Gemini models (benchmarked):** `gemini-3.8-flash`, `gemini-3.5-flash`,
  `gemini-3.1-pro-preview`, `gemini-3.6-flash`, and `gemini-3.7-flash` all agreed with
  the key on 60 of 60 stimulus-included MCQs. `gemini-3.8-flash` (cheapest thinking
  model at an unverified third-party rate of ~$1.00/1k items) and
  `gemini-3.1-pro-preview` (~$4.33/1k items) were chosen as the two verification
  solvers.
- **Lite Gemini models (benchmarked):** `gemini-3.1-flash-lite` (95.0%, no thinking)
  and `gemini-3.5-flash-lite` (88.3%, no thinking) missed items.
- **Grok 4.20 (first harness without stimuli):** `xai/grok-4.20-non-reasoning` and
  `xai/grok-4.20-reasoning` scored 73% to 75% with 8 to 14 unparseable replies out of
  60 (not directly comparable because stimuli were omitted).
- **Unusable on project `claude-code-507316`:** Claude Haiku, Sonnet, and Opus 5.5
  returned `429` (quota effectively zero); Claude Fable 5.2 returned `403` (publisher
  data sharing required); Mistral and Grok 4.7 returned `404`.

## The 403 block that stopped the runs

About 45 minutes into the full verification runs on 2026-11-19, every Vertex AI call on
project `claude-code-507316` began returning HTTP `403`:

`"Request rejected in accordance with our terms of use and policies"`

This happened for every model, including a one-word prompt (the same message that
blocked the project on 2026-10-06). Both the full MCQ run (1,340 of 2,278 items
remaining) and the FRQ run (219 of 594 items remaining) were stopped by hand. The
cause is not recorded in the repository; the Google Cloud console and the owner's
email are the places to check.

## Stored outputs

| Repository path | What it holds |
| --- | --- |
| `docs/handoff/rounds/2026-11-19-vertex-model-bench/README.md` | Benchmark summary, agreement and unverified cost table, and unusable Vertex model notes |
| `docs/handoff/rounds/2026-11-19-vertex-model-bench/bench-gemini.py` | Benchmark script for the 7 Gemini models on 60 stimulus-included MCQs |
| `docs/handoff/rounds/2026-11-19-vertex-model-bench/bench-grok.py` | First-harness benchmark script for Grok 4.20 models (omitted stimuli) |
| `docs/handoff/rounds/2026-11-19-vertex-model-bench/results-gemini.json` | Per-item answers and token counts for the 7 Gemini models on the 60-item benchmark |
| `docs/handoff/rounds/2026-11-19-vertex-model-bench/results-grok.json` | Per-item answers and token counts for `xai/grok-4.20-non-reasoning` and `xai/grok-4.20-reasoning` (no stimuli) |
| `docs/handoff/rounds/2026-11-19-w002-verification/README.md` | W-002 verification run summary, 403 block details, results, and recorded spend (~$27) |
| `docs/handoff/rounds/2026-11-19-w002-verification/pilot/observations.jsonl` | Resumable per-pass observations (400 lines: 100 MCQs, 2 models, 2 passes) with usage and cost |
| `docs/handoff/rounds/2026-11-19-w002-verification/pilot/report.json` | Pilot summary report (100 items, 50/50 corrupted caught, 0/50 false flags, $1.0738 spent) |
| `docs/handoff/rounds/2026-11-19-w002-verification/pilot/flags.json` | Clean-item false flags from the pilot (`[]`, 0 false flags) |
| `docs/handoff/rounds/2026-11-19-w002-verification/full/observations.jsonl` | Resumable observations from the stopped full MCQ run (3,742 lines covering 938 of 2,278 MCQs) |
| `docs/handoff/rounds/2026-11-19-w002-verification/frq/observations.jsonl` | Resumable observations from the stopped FRQ run (375 of 594 FRQs answered and graded) |
| `docs/handoff/rounds/2026-11-19-w002-verification/frq/report.json` | FRQ run summary (375 checked, 12 flagged, 219 failures, $14.8598 estimated spend) |
| `docs/handoff/rounds/2026-11-19-w002-verification/frq/flags.json` | The 12 flagged FRQ items (10 biology, 2 calculus-bc) with lost rubric rows and scores |
