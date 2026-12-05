FULL REVIEW

## 1. Verdict: BLOCK

The thermo-r2 blockers are fixed. The Section II draft is now flushed at the deadline through `useSequencedSaves`, there is one claim transaction, and the shared helpers `mockExamSpec` and `advanceExpiredSection` exist. Performance and auth also improved. The product still fails on the dimension that matters most, exam fidelity:
- Calculus BC unit weights are wrong.
- Mock Section II is made of 3-point practice items, not the AP free-response question types.
- No question has a stimulus (graph, table or passage), and Calc has no calculator or no-calculator split.
- At least 1 in about 22 sampled multiple-choice questions has two correct answers.
- Scheduled mocks never arrive (known issue 1).

Grading spend is unbounded through mocks and the tutor. Main CI is red. Several mobile problems remain, and no dimension reaches 9.

## 2. Scores

| Dimension | R3 | R2 | Justification |
|---|---|---|---|
| Code quality | 6 | 6 (thermo 4) | Thermo Q-1, Q-2 and Q-4 are fixed. Known issues 1, 2 and 4 remain, plus a biased shuffle, a date parser copied 4 times and a check-then-act grade cap. |
| Readability | 6 | 5 | Largest source file is 473 lines; 72 lines are over 120 characters (69 in round 2); no react-hooks or jsx-a11y lint. |
| Modularity | 6 | thermo 4 | Spec, section, topics and saves helpers now exist. The three selectors are still copies until r2-A lands, `examWeight` is regex-parsed at runtime, and fetch/error logic is duplicated in the saves hook. |
| Type safety | 5 (6 with r2-A) | 7 (thermo 3) | No `as never`. 16 unchecked `response.json() as` casts, `topicId` is a string decoded by `unitOf`, `examWeight` is a string, and Zod `.optional()` fields remain after r2-A. |
| Tests | 6 | 6 (thermo 5) | 328 of 328 web tests pass (I ran them). The hook test mocks React itself; no upgrade-migration test on a populated database; e2e red on main. |
| Security and privacy | 7 | 8 | Headers-only identity and stripped answer keys hold. Mock grading is uncapped, the tutor has no daily cap, and the grade cap can be raced. |
| Performance | 7 | 6 | Production content cache never re-stats, and the mistakes page loads in parallel. Search returns an 8,360 px desktop / 12,224 px mobile page. Thin evidence: nothing was measured. |
| Accessibility | 6 | 7 | Keyboard hints still show on touch; no jsx-a11y lint; the Section II timer is not sticky. Thin evidence: no axe run. |
| UI visual quality | 6 | 6 | Ink progress bars and top-coloured course cards are unchanged; Review shows the same numbers twice. |
| UI design | 6 | 5 | The topic page hierarchy is fixed. The practice control card is cluttered, Home is 2,235 px of mostly "20 new, 0 due" tiles, and the tutor shows a false error. |
| Navigation and IA | 6 | 5 | Tutor is in the nav and breadcrumbs are consistent. The plan dumps 11 items on today and none on Oct 8, mocks never appear, and Home says "0 missed questions" next to "Mistake notebook (31)". |
| Mobile | 5 | 5 | Curate overflows to 460 px; touch users see keyboard UI; the exam timer is hidden or not sticky. |
| Copy and content | 5 | 5 | Rationale prefixes are now 100%. I found a two-answer item and an undefined function. Only 20 of 498 FRQs have scoring notes, all 2,490 items are "generated", and there are 0 videos. |
| Exam fidelity (new) | 4 | n/a | Section counts, times and weights match for all four courses. Calc unit weights, FRQ types and points, calculator parts and stimuli do not. |
| Feature completeness | 6 | 5 | A two-section mock with a graded Section II now exists. Still no stimuli, no videos, and no working mock schedule. |
| AI tutor and grading | 6 | 6 | There is now a separate grader provider and a grader-eval script. Scoring notes cover 4% of FRQs, spend is unbounded, and parallel tool calls are not verified. |
| Docs and ops | 6 | 7 | Draft decision 45 documents the mock-date bug as the design; CI is red; no upgrade rehearsal for 0006-0014. |
| Overall product | 5 | 5 | Better daily tool, but mocks do not rehearse the real exams and the plan never schedules them. |

## 3. Findings

**Blockers**

**R3-1 (blocker, exam fidelity).** Mock Section II does not follow the AP free-response format.
- Evidence:
  - `packages/content/src/schema.ts:134-160` has no FRQ type or stimulus field.
  - FRQ point totals in the bank are 3-6 (Bio 3-5, Calc 3-5, Phys 3-5, Psych 3-6).
  - The real exams use:
    - Bio: 2 long (8-10 points) and 4 short (4 points).
    - Physics 1: Mathematical Routines, Translation Between Representations, Experimental Design and Analysis, and Qualitative/Quantitative Translation (8-12 points each).
    - Calc: 9 points each.
    - Psych: an Article Analysis Question and an Evidence-Based Question (7 points each).
  - `lib/mock-exam.ts:166-200` picks FRQs by unit weight only.
- Fix: add `frqType` and `points` to the FRQ schema, author exam-format FRQs per course, and make the mock spec list FRQ slots by type.
- Verify: a content-check rule asserting each course's mock spec can fill every typed slot; inspect a generated mock.

**R3-2 (blocker, exam fidelity).** Calculus BC unit weights are wrong.
- Evidence: `courses/calculus-bc/course.yaml:27-54` gives Units 1-4 "5-10%", Unit 6 "15-20%" and Unit 9 "10-15%". The College Board BC weights are U1-3 4-7%, U4 6-9%, U5 8-11%, U6 17-20%, U7 6-9%, U8 6-9%, U9 11-12%, U10 17-18%. `allocateUnitCounts` therefore over-samples Units 1-4.
- Fix: correct the yaml to the course description and store weights as `{min,max}` numbers.
- Verify: a test that the midpoints of the weight ranges sum to about 100 and that the yaml matches a pinned table.

**R3-3 (blocker, copy/content and exam fidelity).** At least one question has two correct answers.
- Evidence: in `questions/psychology/3.1.json` (q05), the key is A, "cohort effects that can confuse age with generation". Option D, "difficulty separating age differences from generational differences", says the same thing, and its own rationale explains why it is right. Options B and C are also the same idea (attrition).
- Fix: rewrite the item, then run an LLM or manual duplicate-option audit over all 1,992 multiple-choice questions and add a `reviewed` flag.
- Verify: an audit report; `content:check` fails when an unreviewed item is used in a mock.

**R3-4 (blocker, navigation/IA and feature completeness).** Known issue 1 confirmed: mocks never arrive.
- Evidence: `apps/web/src/lib/plan.ts:110-113` steps 14 days from `today`. `desktop-plan.png` shows no mock in Today or This week. Draft decision 45 (r2-docs) writes this down as the intended design.
- Fix: anchor mock dates backwards from the exam date, and correct decision 45.
- Verify: a plan test with `today` and `today+1` that expects the same mock dates.

**R3-5 (blocker, security and AI grading).** Known issue 2 confirmed, plus the tutor is uncapped.
- Evidence: `DAILY_CAP` exists only in `app/api/frq-grades/route.ts:20,97-101`; mock Section II grading never checks it. `app/api/tutor/chat/route.ts` has no per-day cap; `loop.ts:63` bounds only the rounds within one message. The cap is count-then-grade, so parallel requests can exceed it.
- Fix: one `reserveGradingBudget(user, n)` that atomically inserts reservations, used by practice, mock and tutor.
- Verify: route tests that 41 concurrent grade requests and a 6-FRQ mock at 38 used both stop at 40.

**R3-6 (blocker, docs/ops).** Known issue 5 confirmed: main CI is red.
- Evidence: the e2e fix is only on `r2-ci` (`e276eb0`, `e2e/frq-grading.spec.ts`).
- Fix: merge it.
- Verify: a green CI run on main.

**High**

**R3-7 (high, exam fidelity).** The Calc mock has no Part A/Part B or calculator split.
- Evidence: `git grep -i calculator` finds nothing in `apps/web/src`, `packages/content/src` or the Calc `course.yaml`. The real exam has Section I as 30 questions in 60 minutes without a calculator plus 15 in 45 minutes with one, and Section II as 2 questions in 30 minutes with a calculator plus 4 in 60 minutes without.
- Fix: sub-parts in `mockExam` with their own timers and a `calculator` flag on each question.
- Verify: a spec test for Calc parts and an e2e test of the part transition.

**R3-8 (high, exam fidelity).** No stimulus items.
- Evidence: every question has only `stem` plus options or rubric. The current AP Psych, Bio and Physics multiple-choice sections are heavily built on data, graphs and passages. 0 Calc stems reference a figure or table.
- Fix: an optional `stimulus` field (table, image or passage) shared across a set; author sets.
- Verify: the share of stimulus items per course reported in `content:check`.

**R3-9 (high, copy and content).** Ambiguous or underspecified stems.
- Evidence:
  - `questions/calculus-bc/6.5.json` (q05): G is never defined.
  - In calculus-bc 9.5 (q04), the keyed rationale stops at displacement (e-1, 2) and never adds r(0).
  - Physics 2.8 (q01) and 7.1 (q04) are the same spring problem.
  - The calculus-bc 6.14 (q03) stem carries boilerplate ("Assume all expressions are real…") seen in 5 stems.
- Fix: a stem audit and a check for near-duplicate items across topics.
- Verify: a re-sample of 30 items with 0 defects.

**R3-10 (high, AI tutor and grading).** The grader is mostly uncalibrated.
- Evidence: only 20 of 498 FRQs carry `scoringNotes` on every criterion; the sampled Calc, Physics and Psych FRQs have none.
- Fix: add notes to every FRQ used in mocks, and run `scripts/grader-eval.ts` in CI with a tolerance threshold.
- Verify: notes coverage of 100% for mock-eligible FRQs, plus an eval report.

**R3-11 (high, mobile).** Exam timer visibility.
- Evidence (inferred from classes):
  - The Section I timer is `sticky top-16` (`MockExamTaker.tsx:196`), but the mobile header is sticky, z-30 and two rows tall (about 100 px, `AppShell.tsx:22-23`), so the timer sits under it.
- Evidence (observed):
  - The Section II timer is a plain `<p>` (`MockExamFrqSection.tsx:51`), and it scrolls away in `mobile-mock-in-progress.png`.
  - The mobile sticky bar holds only "Submit exam".
- Fix: put the timer in the sticky bottom bar on mobile, and offset the top sticky by the header height.
- Verify: a Pixel 7 e2e test that the timer stays in the viewport after scrolling.

**R3-12 (high, mobile).** Curate overflows horizontally.
- Evidence: `mobile-curate.png` is 460 px wide at a 390 px viewport; the selects and inputs run past their card.
- Fix: `w-full min-w-0` on the form controls.
- Verify: an e2e check that `scrollWidth <= innerWidth` on every page in the mobile project.

**R3-13 (high, type safety).** Unchecked client JSON casts.
- Evidence: `TutorChat.tsx:50,88`, `FrqItem.tsx:89`, `PracticeItemShared.tsx:30`, `TutorPageClient.tsx:46,79`, `MockExamGradeRetry.tsx:26`, `video-metadata.ts:17`, `google-auth.ts:149`, `siwc.ts:95`, `tutor-bridge/server.ts:131,140`, `grading/index.ts:220,230`, `provider.ts:72,109`.
- Fix: export response schemas from `lib/api-schemas` and parse on the client.
- Verify: `git grep "json()) as"` returns 0.

**R3-14 (high, navigation/IA).** The plan dumps today's load.
- Evidence: `desktop-plan.png` shows 11 items today (4 flashcard rows and 7 topics across Bio Units 1-3 and Calc Units 1-2), then 1 item per day with Thu Oct 8 empty.
- Fix: cap returning weak topics per day and spread them with new topics; show an estimated number of minutes per day.
- Verify: a plan test that today's item count is at most N.

**Medium**

**R3-15 (medium, type safety).** What r2-A still leaves.
- Evidence:
  - `topicId` stays a regex string decoded by `unitOf`.
  - `answer` is not constrained to the option keys (`schema.ts` diff).
  - `examWeight` is still a string regex-parsed in `unitWeights` (`mock-exam.ts:43-76`), with a fallback for missing weights.
  - `scoringNotes` and `lesson` are optional.
  - The date parse `split('-').map(Number) as [...]` appears in `exam.ts:9`, `plan.ts:99`, `streak.ts:21` and `content/schema.ts:13`.
- Fix: a `.refine` that the answer is among the option keys, structured `{unit, topic}` ids, numeric weights and one `parseDay`.
- Verify: grep counts and schema tests.

**R3-16 (medium, code quality).** Biased shuffle survives r2-A.
- Evidence: `sort(() => random() - 0.5)` in `mock-exam.ts:117-140`; r2-A wraps it as `shuffled`.
- Fix: Fisher-Yates with the seeded random.
- Verify: a chi-square test over 10,000 shuffles.

**R3-17 (medium, tests).** The hook test does not run React.
- Evidence: `lib/use-sequenced-saves.test.ts:3-14` mocks `useState`, `useRef` and `useEffect`, so re-render and stale-closure bugs cannot fail it.
- Fix: `renderHook` from Testing Library.
- Verify: the test fails if `flush` captures a stale `pending` set.

**R3-18 (medium, docs/ops).** No upgrade rehearsal.
- Evidence: `packages/db/test/migrations.test.ts` checks shape only (`:14`, `:40`). Nothing applies 0006-0014 to a populated 1.0.0 dump. Reading the SQL, I found nothing unsafe (0012 backfills before `SET NOT NULL`).
- Fix: a fixture dump from 1.0.0 migrated in CI.
- Verify: the test passes with rows in `attempts`, `review_cards` and `flashcard_progress`.

**R3-19 (medium, AI tutor and UI design).** Known issue 3 confirmed.
- Evidence: "Pick an answer first." shows under an empty composer with no pending question (`desktop-tutor.png`, `mobile-tutor.png`).
- Verify: a component test.

**R3-20 (medium, code quality).** Known issue 4 confirmed: `claimMockExam` is not called outside tests.

**R3-21 (medium, mobile and accessibility).** Keyboard UI shows on touch.
- Evidence: `mobile-practice.png` shows the "Keyboard answer shortcuts" checkbox and "Choose an answer with 1-4 or A-D, then press Enter."
- Fix: hide both under `pointer-coarse`.
- Verify: a mobile e2e assertion.

**R3-22 (medium, navigation/IA).** Home contradicts itself.
- Evidence: the Due today tile says "0 missed questions" directly above "Mistake notebook (31)" (`desktop-home.png`).
- Fix: label it "0 missed questions due".

**R3-23 (medium, UI design).** Review repeats itself.
- Evidence: in `desktop-review.png`, "0 ready / 31 queue" appears in the first card, again in a 3-tile row, and a third time in the empty state plus "Coming up".
- Fix: one summary.

**R3-24 (medium, UI design).** The practice control card is cluttered.
- Evidence: two checkboxes, Practise again, and Previous/Next all sit above the question. "Not quite. The answer is D." repeats the inline labels (`desktop-practice-frq-graded.png`).
- Fix: move the toggles into a settings menu and drop the redundant sentence.

**R3-25 (medium, readability).** Lint gaps.
- Evidence: `eslint.config.mjs` has no react-hooks or jsx-a11y plugin (round 2 H-2 not fixed); 72 lines are over 120 characters.
- Fix: add both plugins.
- Verify: lint is clean.

**R3-26 (medium, performance).** Search is unbounded.
- Evidence: "enzyme" renders 8,360 px on desktop and 12,224 px on mobile.
- Fix: paginate or group results with a count.

**R3-27 (medium, modularity).** The saves hook duplicates its write paths.
- Evidence: `use-sequenced-saves.ts:32-120` has `persistAnswer` and `saveFlag` as copied fetch, error and in-flight code.
- Fix: one `send(key, url, body)`.

**R3-28 (medium, exam fidelity and content).** Distractors are trivially wrong, and some are padded.
- Evidence: Bio "consumers switch to photosynthesis" and "guaranteed decline"; Psych "psychosurgery". psychology-5.5 (q04) option C is padded with a definition, which looks like gaming decision 38.
- Fix: a plausibility pass on distractors.

**Low**

**R3-29 (low, feature completeness).** Still 0 videos ("No video picked yet", `desktop-topic.png`).

**R3-30 (low, UI visual quality).** Round 2 B-4 not fixed.
- Evidence: progress bars are still ink, not the success token (`desktop-home.png`, `desktop-topic.png`).

**R3-31 (low, copy).** The unit-test report is confusing.
- Evidence: "0/1 correct · 0 answered" and "Answer 3 more questions in…" on an all-unanswered test (`desktop-report-0.png`).

**R3-32 (low, docs).** Draft decision 45 says "fixed dates: every 14 days from today", which contradicts itself. Rewrite it with R3-4.

**R3-33 (low, tests and ops).** Two screenshots do not show their intended state, so neither the launcher nor the graded-FRQ UI could be judged.
- `mock-launcher.png` is identical to the in-progress exam.
- `practice-frq-graded.png` shows a multiple-choice question.
- Fix: the capture script.

## 4. What raises each sub-9 score to 9
- **Code quality:** R3-4, R3-5, R3-16, R3-20, R3-27, plus r2-A merged.
- **Readability:** R3-25.
- **Modularity:** R3-27, R3-15, r2-A.
- **Type safety:** R3-13, R3-15, r2-A.
- **Tests:** R3-6, R3-17, R3-18, R3-33, plus a mobile overflow check (R3-12).
- **Security and privacy:** R3-5.
- **Performance:** R3-26, plus measured answer-route p95.
- **Accessibility:** R3-11, R3-21, R3-25 (jsx-a11y), plus an axe run on mobile.
- **UI visual quality:** R3-23, R3-24, R3-30.
- **UI design:** R3-19, R3-22, R3-23, R3-24.
- **Navigation and IA:** R3-4, R3-14, R3-22.
- **Mobile:** R3-11, R3-12, R3-21.
- **Copy and content:** R3-3, R3-9, R3-28, R3-31, R3-10.
- **Exam fidelity:** R3-1, R3-2, R3-3, R3-7, R3-8, R3-4.
- **Feature completeness:** R3-1, R3-8, R3-29, R3-4.
- **AI tutor and grading:** R3-5, R3-10, R3-19, plus live verification of parallel tool calls (not verified).
- **Docs and ops:** R3-6, R3-18, R3-32.
- **Overall product:** every blocker and high finding.

## 5. Verified fixed from round 2 / thermo
- **Fixed:**
  - Thermo Q-1: `useSequencedSaves.flush` and the `182f466` e2e test.
  - Q-2: `markFrqMockGradesPending` is gone.
  - Q-3: `$type` on `kind` and `section` (`schema.ts:272,284`).
  - Q-4: `mockExamSpec` and `advanceExpiredSection`; one `=== 'half'` left.
  - Q-9: the template-DB branch is gone.
  - Q-10: the overload is gone.
  - Q-11: one shared constant.
  - Q-12: `renderFrqStem` is shared.
  - Q-13: the FNV hash and `shuffleOnMount` are gone.
  - Q-15: the saves hook exists.
  - Q-18: `uuidSchema` is used.
- **Fixed from round 2:**
  - A-2: production cache does not re-stat; mistakes load with `Promise.all`.
  - A-4: 0 `as never`; tutor chat uses `tutorChatRequestSchema`.
  - E-1: `AYC_GRADER_PROVIDER`.
  - E-5: production mock refused (`provider.ts:313`).
  - H-1: the 30% length gate (`content-check.ts:136`).
  - C-3: Tutor is in the nav.
  - C-6: topic hierarchy.
  - D-1: practice is one-at-a-time by default.
  - G-1: rationale prefixes now 7,968 of 7,968.
  - G-4: the mock has an FRQ section, but see R3-1.
  - H-3: content guide covers lesson, flashcards and `scoreBands`.
- **Not fixed:**
  - B-4 (ink bars).
  - H-2 (lint plugins; long lines rose from 69 to 72).
  - D-8 (keyboard hints on touch).
  - G-3 (videos still 0; every question still unreviewed).
- **Regressed:** the C-1 mock schedule remains broken and is now written into docs as the intended design.

## How I verified
- Read the files at `182f466` with `sed` and `grep`, and ran `wc -l` and `git grep` for casts, `unknown`, `eslint-disable` and `split('.')`.
- Ran `pnpm --filter web test`: 51 files, 328 of 328 tests pass.
- Read the r2-A diff, the r2-docs diff and `r2-ci`.
- Read all four `course.yaml` files and migrations 0006-0014.
- Spot-checked 22 multiple-choice questions and 4 FRQs with a Python sampler over `packages/content/questions`.
- Viewed 13 screenshots at both widths (desktop home, mock in progress, report, plan, review, tutor, topic, graded FRQ and launcher; mobile practice, mock in progress, curate, home and tutor).
- **Inferred, not observed:** the Section I timer sitting under the mobile header (from CSS classes). Gemini parallel tool-call grouping was not verified.

Relevant paths:
- `/Users/<owner>/Projects/ayc/apps/web/src/lib/plan.ts`
- `/Users/<owner>/Projects/ayc/apps/web/src/lib/mock-exam.ts`
- `/Users/<owner>/Projects/ayc/packages/content/courses/calculus-bc/course.yaml`
- `/Users/<owner>/Projects/ayc/packages/content/questions/psychology/3.1.json`
- `/Users/<owner>/Projects/ayc/apps/web/src/app/api/frq-grades/route.ts`
- `/Users/<owner>/Projects/ayc/apps/web/src/components/MockExamFrqSection.tsx`
- `/Users/<owner>/Projects/ayc/apps/web/src/lib/use-sequenced-saves.test.ts`