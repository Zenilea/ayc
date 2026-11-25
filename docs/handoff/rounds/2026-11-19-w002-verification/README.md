# W-002 blind-solve verification, 2026-11-19

Scripts: `apps/web/scripts/blind-solve.ts` (MCQ) and `apps/web/scripts/frq-check.ts` (FRQ).
Both write resumable `observations.jsonl`; rerun with the same `--out` to continue.

## Status: stopped by a Vertex 403

About 45 minutes into the full runs, every Vertex call on project `claude-code-507316` started returning
403 "Request rejected in accordance with our terms of use and policies", for every model, including a
one-word prompt. The same message blocked the project on 2026-10-06. Both runs were stopped by hand.
Another project on the same billing account (`piii-507316`) answered one probe call. It was not used for
the workload. The cause is not known; the Google Cloud console and the owner's email are the places to look.

## Results so far

- `pilot/`: 100 MCQs, 2 models, 2 passes. All 50 deliberately wrong keys flagged, 0 of 50 false flags, $1.07.
  The blind solve never sees the key, so this mainly shows the models solve the items.
- `full/`: 938 of 2,278 MCQs solved by `gemini-3.1-pro-preview` and `gemini-3.8-flash`, two passes each
  (second pass with shuffled options). 937 agree with the key everywhere. One split:
  `calculus-bc-1.4-q12` (key D; Pro chose C on the shuffled pass only). No outright disagreement.
- `frq/`: 375 of 594 FRQs answered by `gemini-3.1-pro-preview` and graded by the product grader against the
  rubric. 12 flagged (10 biology, 2 calculus-bc), 15 of 1,558 rubric rows lost. 219 calls failed with the 403.
  A flag means a strong independent answer lost a row: the rubric row, the grader or the model may be at
  fault. `flags.json` lists them.

## Spend

About $27 of the $300 credit: MCQ run $10.23, FRQ run $14.86, pilot $1.07, benchmark and probes about $1.
FRQ cost counts a flat $0.01 per grade because `gradeFrq` reports no token usage.
