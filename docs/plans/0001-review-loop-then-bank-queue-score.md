---
format_version: 1
id: PLAN-0001
status: draft
created: 2026-10-06
updated: 2026-11-20
---

# Close the review loop, then build the trustworthy bank, adaptive daily queue and exam-score layer

## Goal

Run the phases in order, except that W-002 runs first inside the Vertex credit window (ADR-0007). Each phase is complete only when its items are done, its work is merged to main with gates and CI green, and a fresh harsh review of that phase scores every dimension 9 or more (ADR-0001):

- Phase 0: W-001.
- Phase A: W-002 to W-005.
- Phase B: W-006 and W-007.
- Phase C: W-008 to W-011.

Plan-wide constraints:

- Gemini only through Vertex on project claude-code-507316 with allowlisted IDs, server-side, until the Vertex credit is spent (ADR-0007).
- Vertex spend is bounded by the $300 credit that ends about 2026-11-30, not the earlier $20.
- Single user.
- College Board May 2027 formats.
- docs/design/tokens.md rules.
- Committed migrations are never edited.
- Deploys need owner approval.

## Non-goals

- A public launch, accounts for others, or payments.
- Copying official College Board item text into the bank.
- Deploying to production without fresh owner approval.

## Work items

### W-001 Review loop closes at 9 or more on every dimension

Status: paused
Depends on: []
Blocked by: []
Decisions: [ADR-0001]
Outcome: Round 7 fixes are on main, and the latest harsh review scores every dimension 9 or more.
Acceptance: Gates pass from clean. CI is green on main. content:check reports 0 findings. The live grader eval result is recorded in docs/tutor.md. A fresh harsh Opus review rates every dimension 9 or more.
Instructions: []
Steps:
1. [status: done] Finish the round 7 branches (r7-*), merge them through r7-int, run gates, and merge to main with CI green.
2. [status: in_progress] Run the next harsh review, fix its findings, and repeat until every dimension is 9 or more.
Evidence: [Round 7 merged as e0435e5 with gates from clean on r7-int (unit 49/64/92/385; content:check 0 findings; e2e 95/95; axe 27 pages 0 violations), CI run 37526870243 success on e0435e5, grader eval after round 7 69/70 exact and 70/70 within one (docs/tutor.md), Round 8 review /tmp/ayc-review/round8.md BLOCK (overall 6; sample 14/30 defective), Round 8 merged as 65aa81e with gates from clean on r8-int (unit 49/64/104/390; content:check 0 enforcing findings; e2e 95/95; axe 21 states 0 violations), grader eval after round 8 unchanged at 69/70 exact, CI run 37535422233 failed: Pixel 7 axe scrollable-region-focusable in the mock report on wide stimulus tables, Round 9 review /tmp/ayc-review/round9.md BLOCK (scores 5 to 8; sample 12/30 defective); round 9 fixes running, Round 10 merged and gated, Round 11 merged as 5ab00a1, Round 12 merged as c377a34e with CI green on 37526870243, whole-bank blind sweep repaired (70 clear found), round 13 opencode integration of the five sweep branches plus r13-code gated (content:check 0, unit 49/65/169/445, lint/typecheck/format 0, e2e 97/97, build 0) and pushed main to 6c124f76, round 13 harsh zen-model review /tmp/ayc-review/round13.md PASS with conditions (0 clear defects in four 30-item samples), rounds 14-16 review loop run and defects fixed: content:check now 0 enforcing AND 0 advisory in all four courses; near-duplicate-option/unacceptable-close-to-acceptable/giveaway promoted to enforcing, 37 rationales/stems damaged by a deleted inline math segment rewritten and guarded by a new enforcing interior-double-space rule, new enforcing rubric-part-labels rule, breadcrumb target-size axe fix, content README layout corrected; main 4134bdfd with unit tests 49/65/178/449, lint/typecheck/format/build 0, e2e 97/97 and CI green; AI-tutor-grading still cannot be scored because the live grader eval is blocked on the owner-side Vertex 403]

### W-002 Answer keys are independently verified

Status: paused
Depends on: []
Blocked by: [EXT-VERTEX-403]
Decisions: [ADR-0001, ADR-0006, ADR-0007]
Outcome: Every MCQ key and FRQ rubric answer has been checked by a blind solve from a second allowlisted Gemini model. Disagreements are quarantined from practice and mocks until resolved.
Acceptance: A 100-item pilot that includes known wrong keys catches at least half of them, with a projected full-bank cost within the $80 that ADR-0007 allots to verification. If the pilot fails, the item stops with its evidence. The full run has no unresolved disagreement left in practice or mocks.
Instructions: [EXT-VERTEX-403 clears when claude-code-507316 accepts Vertex calls again or the owner names another project. Then rerun with the same --out directories.]
Steps:
1. [status: done] Build the blind-solve script and run the 100-item pilot.
2. [status: in_progress] Run every MCQ through the blind solve and triage disagreements and stems the models call unanswerable.
3. [status: in_progress] Add an FRQ rubric check to the script, run it on every FRQ, then resolve or quarantine each disagreement.
Evidence: Pilot 50/50 wrong keys flagged, $1.07. Partial: 938/2278 MCQs, 937 agree, 1 split; 375/594 FRQs, 12 flagged. Stopped by Vertex 403. Details in docs/handoff/rounds/2026-11-19-w002-verification.

### W-003 Items carry learning-objective and blueprint tags with a coverage map

Status: todo
Depends on: [W-001]
Blocked by: []
Decisions: [ADR-0001]
Outcome: Every item names its College Board learning objective and exam-blueprint slot. A coverage map per course shows gaps against the exam weights.
Acceptance: content:check fails on a missing or unknown tag. The coverage page renders for all four courses. Tests cover the tag schema.
Instructions: []
Steps:
1. [status: todo] Add tag schema, tags, the content:check rule and the coverage view.
Evidence: []

### W-004 Template-flagged items leave practice, and the student can flag a bad item

Status: todo
Depends on: [W-001]
Blocked by: []
Decisions: [ADR-0001]
Outcome: A keep list hides template-flagged or quarantined items from practice and mocks without deleting them. A one-tap control lets the student flag a confusing or wrong item. Flagged items are listed for review.
Acceptance: Unit and e2e tests show hidden items never served. Mocks still meet the College Board counts. A flag round-trips to the review list.
Instructions: []
Steps:
1. [status: todo] Implement the keep list, the flag control and the review list with tests.
Evidence: []

### W-005 The FRQ grader is validated against official scoring

Status: todo
Depends on: [W-001]
Blocked by: []
Decisions: [ADR-0001]
Outcome: The AI grader's agreement with released FRQs scored by College Board scoring guidelines is measured per course and recorded.
Acceptance: docs/tutor.md reports per-row agreement on released FRQ samples in all four courses. Rows below 80% agreement have a recorded remedy or are marked untrusted for drills.
Instructions: []
Steps:
1. [status: todo] Assemble released FRQ samples with official scores (stored privately, not in the bank), run the grader, and record agreement.
Evidence: []

### W-006 A per-skill mastery estimate predicts performance

Status: todo
Depends on: [W-002, W-003, W-004, W-005]
Blocked by: []
Decisions: [ADR-0001]
Outcome: An Elo-style per-skill mastery estimate with forgetting is updated from every answer, mistake and card review.
Acceptance: On replayed answer history, it predicts the next answer better than per-unit accuracy. If it does not, the item stops with its evidence.
Instructions: []
Steps:
1. [status: todo] Implement the estimate in the db and web layers, and run the replay comparison.
Evidence: []

### W-007 One capped Today queue replaces the scattered daily surfaces

Status: todo
Depends on: [W-006]
Blocked by: []
Decisions: [ADR-0001]
Outcome: Home leads with one Today list of about 25 minutes: due cards; recent mistakes; the weakest skills; one FRQ when due. Sessions can be phone-sized at 5, 10 or 25 minutes. Plan, review and notebook move off the Home lead.
Acceptance: e2e on desktop and Pixel 7 completes a session. The queue never starves FRQ practice for more than 7 days (unit test). Axe passes.
Instructions: []
Steps:
1. [status: todo] Build the queue service, the Home layout and the session sizes with tests.
Evidence: []

### W-008 Mocks report a predicted 1-5 score band with a trend

Status: todo
Depends on: [W-007]
Blocked by: []
Decisions: [ADR-0001]
Outcome: Each mock report shows a score band from College Board section weights and approximate cut ranges, with a trend to May 2027.
Acceptance: The band is never a single number. Bands computed by hand for past mocks match. Band width is one AP point or less.
Instructions: []
Steps:
1. [status: todo] Implement the band, the trend and the documented cut assumptions with tests.
Evidence: []

### W-009 Pacing is measured per question against section budgets

Status: todo
Depends on: [W-007]
Blocked by: []
Decisions: [ADR-0001]
Outcome: Mocks and timed practice record time per question, flag overruns against the official section budget, and offer a timed-set drill.
Acceptance: Unit tests for the budgets. e2e shows overruns on the report.
Instructions: []
Steps:
1. [status: todo] Record timings, report overruns and add the timed-set drill.
Evidence: []

### W-010 Lost rubric rows drive single-row FRQ drills

Status: todo
Depends on: [W-005, W-007]
Blocked by: []
Decisions: [ADR-0001]
Outcome: A per-course tally shows which rubric-row types the student loses. Short single-row drills target them, graded only on rows W-005 marked trusted.
Acceptance: The tally and drills render and grade in tests. Untrusted rows are excluded.
Instructions: []
Steps:
1. [status: todo] Build the tally, the drill generator and the grading path.
Evidence: []

### W-011 Exam-tactics cards per course

Status: todo
Depends on: [W-007]
Blocked by: []
Decisions: [ADR-0001]
Outcome: Each course has a short set of exam-day tactics cards in the review flow, matching College Board May 2027 rules.
Acceptance: Cards pass content:check. They appear in review. Each rule cites its College Board source page.
Instructions: []
Steps:
1. [status: todo] Author and wire the cards.
Evidence: []

### W-012 Items sourced from the owner's course materials

Status: todo
Depends on: [W-002]
Blocked by: [EXT-OWNER-COURSE-PDFS]
Decisions: [ADR-0001]
Outcome: Lessons, cards and items generated only from cited chunks of the owner's PDFs, verified through the W-002 pipeline.
Acceptance: In a blind owner rating, 20 sourced items beat 20 existing ones. Every sourced item cites its chunk.
Instructions: [EXT-OWNER-COURSE-PDFS clears when the owner puts PDFs and notes in the vault Courses/ folders.]
Steps:
1. [status: todo] Ingest, chunk, generate per chunk and verify.
Evidence: []
