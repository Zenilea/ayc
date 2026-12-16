# Merge readiness audit

Read-only audit of AYC at `9f5b894c` (`main`), 2026-12-15, on a Windows 11 PC with Node 26.12.1 and pnpm 12.8.1. No app code was changed.

## Summary

- **Content is ready to move.** 4 courses, 31 units, 249 topics, 2,872 questions. `pnpm content:check` passes with no violations and no advisory candidates.
- **Answer keys are only partly verified.** Models have solved 1,036 of 2,278 MCQs without seeing the key, but only 39 in Physics 1 and 37 in Psychology. No Physics 1 or Psychology FRQ has been checked. 13 items are flagged.
- **The app is single-owner.** Do not add other users before separating admin routes from student routes (bug 1).
- **Move the content and the pure logic, not the whole app.** The database layer, auth, scripts and tutor bridge are tied to one owner on one machine.
- **The production build and several tests fail on Windows.** The causes found are portability faults in scripts and tests, not app logic.

## Content counts

| Course | Units | Topics | Questions | MCQ | FRQ | FRQ with exam type | Practice FRQ | Stimuli | Flashcards |
|---|---|---|---|---|---|---|---|---|---|
| Physics 1 | 8 | 43 | 494 | 384 | 110 | 40 | 70 | 26 | 258 |
| Biology | 8 | 60 | 684 | 528 | 156 | 38 | 118 | 40 | 360 |
| Calculus BC | 10 | 111 | 1,212 | 966 | 246 | 24 | 222 | 59 | 666 |
| Psychology | 5 | 35 | 482 | 400 | 82 | 12 | 70 | 30 | 210 |
| **Total** | **31** | **249** | **2,872** | **2,278** | **594** | **114** | **480** | **155** | **1,494** |

Every topic has at least 8 MCQs, 2 FRQs, a lesson, a worked example and 6 flashcards. There are no duplicate ids, unused stimuli or topics without a question file.

Distinct full mocks the bank supports, as reported by `content:check`: Physics 1 8, Biology 6, Calculus BC 4, Psychology 4.

### Questions by status

The question schema has no `status` field. All 2,872 items have `source: "generated"`; none is `official-link`. The nearest thing to a status is whether a model has solved the item without seeing the key. The table counts distinct ids across the runs below; the bank has not changed since.

| Course | MCQ solved | MCQ not checked | FRQ checked | FRQ not checked | Flagged |
|---|---|---|---|---|---|
| Physics 1 | 39 | 345 | 0 | 110 | 0 |
| Biology | 528 | 0 | 153 | 3 | 10 FRQ |
| Calculus BC | 432 | 534 | 222 | 24 | 2 FRQ, 1 MCQ |
| Psychology | 37 | 363 | 0 | 82 | 0 |
| **Total** | **1,036** | **1,242** | **375** | **219** | **13** |

Sources, under `docs/handoff/rounds/`:
- **Four-pass check** (`2026-11-19-w002-verification`): two models, two passes each. The full run covers 938 MCQs and stopped early when the provider refused calls; the pilot covers 100, 25 per course. Together, 998 MCQs have all four passes. All but one answer matched the key.
- **Benchmark** (`2026-11-19-vertex-model-bench`): 60 MCQs, 15 per course, one pass per model, so a weaker check. All five thinking Gemini models matched every key; two lite models missed 7 and 3. Grok ran the same 60, so it adds none.
- **FRQ check** (`2026-11-19-w002-verification/frq`): one answer per FRQ, graded against the rubric.

### FRQs by exam type

- **Physics 1:** 10 each of mathematical routines, translation between representations, experimental design and analysis, qualitative/quantitative translation.
- **Biology:** 6 each of interpret experimental, interpret experimental with graphing, scientific investigation, conceptual analysis; 7 each of analyze model, analyze data.
- **Calculus BC:** 8 calculator-active, 16 no-calculator.
- **Psychology:** 6 article analysis, 6 evidence-based.

### Counts per unit

Each cell is MCQ / practice FRQ / exam-typed FRQ.

| Unit | Physics 1 | Biology | Calculus BC | Psychology |
|---|---|---|---|---|
| 1 | 51 / 9 / 8 | 60 / 13 / 8 | 138 / 32 / 0 | 84 / 12 / 4 |
| 2 | 75 / 15 / 8 | 84 / 20 / 4 | 84 / 20 / 0 | 103 / 16 / 3 |
| 3 | 43 / 7 / 6 | 48 / 9 / 6 | 52 / 12 / 0 | 94 / 18 / 2 |
| 4 | 35 / 7 / 4 | 52 / 12 / 2 | 65 / 14 / 1 | 66 / 14 / 2 |
| 5 | 54 / 9 / 4 | 44 / 10 / 3 | 101 / 24 / 2 | 53 / 10 / 1 |
| 6 | 53 / 12 / 2 | 72 / 16 / 4 | 122 / 28 / 4 | |
| 7 | 35 / 6 / 3 | 104 / 24 / 4 | 74 / 18 / 3 | |
| 8 | 38 / 5 / 5 | 64 / 14 / 7 | 122 / 26 / 4 | |
| 9 | | | 79 / 18 / 4 | |
| 10 | | | 129 / 30 / 6 | |

## Flagged items

Review these by hand. An FRQ flag means a strong independent answer lost a rubric row, so the rubric, the grader or the solver may be at fault.

- **Start here:** `biology-6.7-q09` lost 3 of its 4 rows; `biology-7.1-q10` lost 2 of 5.
- **One row lost:** `biology-2.5-q16`, `biology-3.3-q17`, `biology-4.2-q15`, `biology-4.2-q16`, `biology-5.4-q09`, `biology-5.5-q09`, `biology-6.6-q10`, `biology-8.3-q15`, `calculus-bc-1.4-q09`, `calculus-bc-2.3-q09`.
- **MCQ split:** `calculus-bc-1.4-q12` (key D; one model chose C on one of its two passes).

Nothing hides these from practice or mocks. Quarantine is still an open item (W-004 in `docs/plans/0001-review-loop-then-bank-queue-score.md`). Flags filed by a student live in the `content_flags` table, not in git; they were not available here.

## Content gaps

1. **No videos.** All 249 topics have `videos: []`. Approved videos exist only in the owner's database until `content:promote` writes them to YAML. Export them first if they matter.
2. **Answer checks missing** for 1,242 MCQs and 219 FRQs (table above).
3. **Thin exam-typed FRQs.** Calculus BC units 1 to 3 have none. Calculus BC unit 4 and Psychology unit 5 have one each. Psychology has 12 in total.
4. **No learning-objective tags**, so coverage against the exam blueprint cannot be measured (W-003).
5. **Course-level links only.** Every topic's `cedUrl` is its course's landing page.
6. **Assumed scoring.** Physics 1 FRQ points are an assumption noted in its `course.yaml`. All four courses use the same score bands, so treat predicted AP scores as rough estimates.
7. **Fixed exam dates.** Each `course.yaml` has a May 2027 date that needs a yearly update.
8. **The FRQ grader is not validated** against officially scored samples (W-005).

## Open branches

Compared with `origin/main`.

| Branch | Ahead / behind | What it still holds | Recommendation |
|---|---|---|---|
| `content/questions-draft` | 0 / 1371 | Nothing; fully merged | Safe to delete |
| `claude/great-fermat-21qcwb` | 1 / 20 | Docs only, 44 files. Removes personal machine and account details from archived handoffs and `docs/operations.md`; adds a README scope section | Merge first. One conflict, in `CHANGELOG.md` |
| `mini-reset/handoffs-2026-11-24` | 1 / 20 | Two historical notes: a round-17 review handoff and a one-line smoke note | Merges cleanly, but redact it first or leave it out |

Two points on the redaction branch:

- `main` is public and still has the unredacted text: 42 files contain the owner's home path. Merging fixes the current files only; git history keeps the old text.
- The branch leaves a cloud project id in 6 files. Remove that too if the owner considers it private.

`plan-0003-haiku` is also fully merged and holds nothing.

## Portability

| Part | Verdict | Notes |
|---|---|---|
| `packages/content` data (YAML, JSON) | **Portable** | Plain files with no runtime dependency. Take this first |
| `packages/content/src` (schema, loader, rules) | **Portable with small edits** | Needs only `zod`, `yaml` and `katex`. Default folders depend on the working directory (`src/index.ts:25-32`); set `AYC_CONTENT_DIR` and `AYC_QUESTIONS_DIR`. Course slugs and FRQ types are hardcoded (`src/schema.ts:155-224`), so a new subject needs a schema change |
| `packages/content/bin/discover-videos.ts`, `promote.ts` | Leave out | The only content files that import `@ayc/db` |
| Pure logic in `apps/web/src/lib` | **Portable** | `review/scheduler.ts`, `streak.ts`, `plan.ts`, `plan-budget.ts`, `flashcards.ts`, `insights.ts`, mock-exam selection, timing and scoring. Copy their tests too |
| Tutor and grader providers | Portable with edits | Provider code is separate from the database. `tutor/tools.ts` and `tool-helpers.ts` import `@ayc/db`; `provider.ts` imports its mock from `@ayc/tutor-bridge` |
| `packages/db` | Port the logic, not the package | PGlite allows one process and one connection. Queries use Postgres-only SQL (`DISTINCT ON`, `FOR UPDATE`, enums, partial indexes). The migrations path depends on the working directory |
| `apps/web` pages and routes | Rewrite against the host app | Next.js 16 and single-owner auth throughout |
| `apps/tutor-bridge` | Leave out | Loopback-only, for one owner's account; token files rely on Unix file modes. Keep `src/mock.ts` if the tutor providers move |
| `scripts/`, `launchd/`, `bin/ayc.mjs` | Leave out | Specific to one macOS machine |

## Bugs worth fixing before a merge

Ranked by harm after a merge. **All were found by reading the code; none was reproduced at run time**, except bugs 9 to 11, which the failing checks show.

### Fix first

1. **No admin role.** `apps/web/src/lib/auth.ts:51-57`. One owner email decides all access. That is the documented design today. Once other users are let in, `/api/backup`, `/api/flags/resolve` and `/curate` open to them as well.
2. **The database can be opened twice.** `packages/db/src/index.ts:26-40`. `getDb` checks the singleton, then awaits `mkdir` before setting it. Two simultaneous first requests can each open PGlite on the same folder, which risks corruption. A failed migration is also cached until restart. Fix: store the opening promise before any `await`, and clear it on failure.
3. **Tutor answers change mastery.** `packages/db/src/practice.ts:377-397`. `courseLatestAttempts` does not filter on `source = 'practice'`, though `CHANGELOG.md:70` says tutor answers do not count. Other queries in the same file do filter.
4. **Mocks can repeat the same FRQs.** `apps/web/src/lib/mock-exam-submit.ts:44-57` records attempts for MCQs only. "Seen" questions come from attempts (`mock-exam-bank.ts:67-73`), so `mock-exam-frq.ts:21-29` treats FRQs used in earlier mocks as new.

### Fix soon

5. **`attempts` has no index.** `packages/db/src/schema-core.ts:47-69`. Most pages read this table by user and course. One student will not notice; many will. Add one on `(user_id, course, question_id, created_at)`.
6. **First sign-in can fail.** `packages/db/src/index.ts:41-54`. `ensureUser` selects, then inserts with no conflict handling, so two parallel first requests can hit the unique email constraint.
7. **The tutor calls ungraded FRQs wrong.** `apps/web/src/app/api/tutor/chat/route.ts:91-100`. The weak-topic ratio divides by all answers, including FRQs with no grade. Two ungraded FRQs read as "0 of 2 right" in the prompt. Divide by graded answers only.
8. **Dates use the server's time zone.** `apps/web/src/lib/plan.ts:251-253`, `packages/db/src/activity.ts:6-9`, `apps/web/src/lib/review/scheduler.ts:82-87`. Meanwhile `apps/web/src/lib/flashcards.ts:26` uses UTC. Daily limits, streaks and due dates can disagree, and will be wrong for users elsewhere.

### Windows and tooling

9. **`pnpm build` fails on Windows.** `apps/web/package.json:14`. `next build` succeeds, then `postbuild` runs Unix shell syntax in `cmd.exe` and stops with `-d was unexpected at this time`. Use a small Node script.
10. **The `ayc` command line breaks on Windows.** `bin/ayc.mjs:18-21` uses `new URL(import.meta.url).pathname`, giving `C:\C:\...`. Use `fileURLToPath`. This explains the 4 backup test failures.
11. **No `.gitattributes`.** With `core.autocrlf=true`, files check out as CRLF and `pnpm format:check` fails on 445 files. Add `* text=auto eol=lf`.

### Minor

12. **Four repeats of one question mark a topic mastered.** `packages/db/src/practice.ts:129-145`. This affects only the stored `topic_progress.status`. The mastery shown in the app counts distinct MCQs (`apps/web/src/lib/progress.ts:31-40`).
13. **The plan continues after exam day.** `apps/web/src/lib/plan.ts:257-280`. Negative days left is treated as the final review period.
14. **Two limits for FRQ length.** `apps/web/src/app/api/frq-grades/route.ts:22` sends at most 8,000 characters to the grader; `apps/web/src/lib/mock-exam-grading.ts:99-104` sends the full answer, up to 20,000.
15. **Refused tutor requests leave empty threads.** `apps/web/src/app/api/tutor/chat/route.ts:111` opens the thread before the budget check at line 156.
16. **A malformed thread id is not validated.** `apps/web/src/app/api/tutor/threads/route.ts:19-21` passes it to a UUID column, so expect a 500 instead of a 404.

## Checks

Run one at a time. "Known" means the failure was already recorded on this PC before the audit.

| Check | Result |
|---|---|
| `pnpm typecheck` | Pass |
| `pnpm lint` | Pass |
| `pnpm content:check` | Pass |
| `scripts/check-visual-patterns.py` | Pass |
| `pnpm format:check` | **Fail, new:** 445 files. Line endings only; passes with `--end-of-line crlf` |
| `pnpm build` | **Fail, new:** `next build` succeeds, `postbuild` fails (bug 9) |
| `packages/db` tests | 61 pass, 4 fail. Known: `backup-cli.test.ts` (bug 10) |
| `packages/content` tests | 181 pass, 1 fail. Known: `curation-scripts.test.ts` expects `/`, gets `\` |
| `apps/tutor-bridge` tests | 46 pass, 3 fail. Known: token storage; Unix file modes |
| `apps/web` tests | 484 pass, 1 fail. Known: `backup-route.test.ts` expects file mode 0600 |
| `pnpm test:scripts` | Fail. Known: `doctor-anthropic.sh`, "a key in the environment file must report set". Probably because Node on Windows ignores the test's `HOME` |

"New" means not in the earlier record, not a regression: the audit changed no code.

### Not checked

- **Browser tests** (`pnpm e2e`) were not run, so no page was checked in a browser.
- **Script tests after `doctor-anthropic.sh`** did not run, because the suite stops at its first failure.
- **Bugs 1 to 8 and 12 to 16** were not reproduced.
- **Answer correctness** was not re-checked; the status table reports the earlier runs.
- **Live tutor and grader calls** were not made.

## Suggested order

1. Merge the redaction branch, and decide on the cloud project id.
2. Review the 13 flagged items and finish the blind solve, Physics 1 and Psychology first.
3. Export any approved videos from the owner's database.
4. Move the content data and schema, then the pure logic with its tests.
5. Fix bugs 1 to 8 in whatever code is carried over. Skip any whose code is left behind.
