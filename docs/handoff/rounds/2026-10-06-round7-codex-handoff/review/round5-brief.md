Round 4 fixes merged to main (round 4 base de8e0ba, main now fb087d1). Claimed changes are in CHANGELOG [Unreleased] and docs/decisions.md 58-63.

- **FLOW (R4-B1, M8, m1, option shuffle, set share):**
  - Submit requests carry `partIndex`, with compare-and-swap and 409 on stale or repeated submits; the client latches until the new part arrives. There is a route duplicate-submit test and a `page.clock` timer-expiry e2e.
  - One part-navigation module, and `examPlan` parsed non-null at the db boundary.
  - `refundAiBudget(reservedAt)` is window-safe. Mock Section II reserves its whole section up front, failed grades and tutor replies are refunded, and the 0016 backfill uses `min(created_at)`.
  - Mock options are shuffled per exam (seeded) and lettered by position. Stimulus sets stay contiguous and in bank order, and set share is capped per course (`mock-stimulus-policy.ts`). The empty-report copy is fixed.
- **UI (R4-M7, M9, m2, m3, m7, R3-23):**
  - The plan caps each day at about 90 minutes, fills round-robin across courses, and takes mock minutes from the exam spec.
  - Home's flashcard tiles are collapsed into one summary, with a Pixel 7 height e2e (under 2,300 px).
  - Review shows no zero count beside an empty state.
  - Search uses a plural helper, titles results from the stem, and gives links a full accessible name.
  - FRQ part labels are inline.
  - Keyboard hints are hidden on coarse pointers, asserted on Pixel 7 and desktop. The round 4 screenshot harness had not emulated touch; it now uses `devices['Pixel 7']`.
  - The axe sweep (WCAG 2 A and AA) runs on desktop and Pixel 7 across 16 pages plus mock in progress, revealed practice and graded FRQ.
  - Sticky-bar e2e, plus `scripts/measure-latency.mjs`.
- **CHECK:** ten content-quality rules in `packages/content/src/content-quality-rules.ts`, wired into content:check (see decision 62).
- **Content:**
  - Calculus BC: 60 varied calculator-active MCQs replacing the 56 template items. They are spread by unit, keys are balanced, and each was numerically verified by the worker. Other fixes: M2, M3, 10.14-q11, s09, and math formatting.
  - Physics 1: every scoring note re-authored, M1, all 24 typed FRQs audited against their type, and 6 per type. 94 of 374 MCQs are linked, in sets of 2 to 5.
  - Biology: M4, M5, legacy templated notes re-authored, 6 per type, and 163 of 528 linked in coherent experiment sets.
  - Psychology: AAQ part F per the College Board 2025 scoring (2 points: cite a finding, then explain support or refute), 6 AAQs and 6 EBQs, and 120 of 400 linked. Grounded rationales, realistic distractors, and stray pipes removed.

Supervisor-observed evidence:
- **Gates from clean on the integrated tree:** format, lint, typecheck, db 63, content 59, web 367, content:check exit 0, visual and build all pass, and e2e 90/90 (dev, mobile and tailscale projects).
- **Full mocks supported:** Biology 6, Calculus BC 4, Physics 1 6, Psychology 4.
- **Latency:** production standalone build with an on-disk data dir, 50 sequential requests per route. Answer route p50 2 ms, p95 4 ms; mock submit p50 2 ms, p95 3 ms.
- **Live grader eval:** `gemini-3.8-flash` on Vertex, 20 golden cases, 70/70 criteria exact.
- **CI:** CI on main for the pushes is not yet checked for fb087d1.

Not done, and why:
- **Videos (R4-m9):** these need a YouTube Data API key that the owner must create. The discover-videos script is ready.
- **Deploy:** waves 1-2 and rounds 1-4 wait for owner approval.
- **`grader-eval` in CI:** CI has no Google Cloud credentials; it is run by hand, and the result is recorded in docs/tutor.md.

Screenshots of fb087d1: /tmp/ayc-shots/round5/*.png. They are 46 shots, and mobile now uses real Pixel 7 emulation.
