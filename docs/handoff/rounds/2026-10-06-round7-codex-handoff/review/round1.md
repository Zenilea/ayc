## Short report

| # | Dimension | Score | One line |
|---|---|---|---|
| 1 | Code quality | 5 | Nothing caches content; mock submit is not atomic; page loads write to the DB; score bands copied three times. |
| 2 | Readability | 3 | Lines run up to 1,023 characters; 102 files fail Prettier and CI never checks it. |
| 3 | Type safety | 6 | Zod covers content, but routes hand-cast request bodies; there is an `as never` and several `!` assertions. |
| 4 | Tests | 6 | 250 unit tests pass, but e2e is thin, retries clicks until they work, and has no mobile project. |
| 5 | Security and privacy | 7 | Auth fails closed and answer keys stay off the page; model tool calls can still write the student's records. |
| 6 | Performance | 4 | Every mock answer click re-reads and re-validates the whole course question bank; mistakes and plan pages read files in a loop. |
| 7 | Accessibility | 5 | Submit dialog has no focus handling; the tutor announces every streamed token; two h1s on the exam page. |
| 8 | UI visual quality | 5 | Tidy but generic; raw slate colours bypass the tokens; spacing breaks the scale; answer feedback has no colour. |
| 9 | UI design | 4 | A banned badge sits above the headline, uppercase letter-spaced eyebrows are everywhere, and a marketing hero leads Home. |
| 10 | Navigation and IA | 4 | The default Next 404, a unit-test URL that dead-ends, three separate review systems, and the tutor only on topic pages. |
| 11 | Mobile | 5 | Header takes three rows; exam timer scrolls away; mistakes page is enormous; keyboard hints show on touch. |
| 12 | Copy and content | 4 | In Biology the right answer is the longest option 66% of the time; no topic has a video; key ideas are thin. |
| 13 | Feature completeness | 4 | No lessons, practice works only once per topic, no free-response or AP-format items in mocks. |
| 14 | AI tutor and grading | 4 | Tutor stream parsing drops events, Gemini 3 tool-call history is likely broken, two FRQ graders disagree. |
| 15 | Docs and ops | 7 | Strong decisions log, changelog and security doc; architecture and components docs are stale. |
| 16 | Overall product | 4 | Wide feature list, but there is nothing to learn from and the scores can be gamed. Not yet a daily path to 5s. |

**Findings:** 57 in total: 2 critical, 12 high, 30 medium, 13 low.

**Top 10:**
1. G-1 (critical): Biology answer key is the strictly longest option in 66% of MCQs (chance is 25%), so mock estimates are inflated.
2. G-2 (critical): All 249 topics have zero videos, and most have one objective and 2 or 3 one-line key ideas. There is no lesson.
3. E-1 (high): `TutorDock.tsx:76-86` splits SSE chunks without buffering, so it drops deltas and the `final` threadId and the conversation loses context.
4. E-2 (high, unverified live): `gemini.ts:26-31,52-59` drops `thoughtSignature` from tool-call history; the default model is Gemini 3.8 Flash.
5. A-1 (high): No content cache. `answers/route.ts:24` re-parses every question file in the course on every mock answer click.
6. C-2 (high): `/c/biology/mock-exam?kind=unit&unit=2` returns 404 when no test is open (`mock-exam/page.tsx:29`), so back, reload and bookmarks dead-end.
7. B-3 (high): `CourseCard.tsx:18` hard-codes 0% while Biology is 20% explored.
8. D-2 (high): Every never-seen card counts as due (360 on day one), and new cards come in file order (`c/[course]/page.tsx:37`, `flashcards/page.tsx:24-25`).
9. D-1 (high): Answered MCQs lock forever (`PracticeSet.tsx:206,219`) and each topic has 8, so practice is one-shot.
10. A-2 (high): `finishMockExam` marks the exam submitted, then records answers one by one and can error halfway; the client then says submit failed when it actually went through.

---

# AYC review, round 1 (HEAD ef024e8)

**What this is based on:** I opened about 30 of the 46 screenshots, read all the core app routes, components and libraries, ran `pnpm lint` (passes), ran web vitest with `AYC_DATA_DIR=memory` (31 files, 250 tests pass), ran `prettier --check` (102 files fail), and computed question-bank statistics with a script.

**Not read or not run:**
- Mobile screenshots not opened: unit, practice, practice-frq-graded, flashcards-topic, flashcards-due, mock-launcher, unit-test-launch, mistakes, plan, search, review, tutor, curate, calc-topic, not-found.
- Files not read: `me/page.tsx`, `insights.ts`, `VideoTabs`, `UnitPath`, curate components, `apps/tutor-bridge`, `scripts/*.sh`, `docs/operations.md`, `docs/security.md`, `docs/tutor.md`, the db schema and `practice.ts`.
- Not run: `pnpm typecheck` (it writes build output) and e2e.

## Scores
The table is the same as in the short report above.

## Findings

### A. Data, API and server code

**A-1 (high). Nothing caches course content.**
- Evidence: `packages/content/src/index.ts:12-22` re-reads and Zod-parses every `course.yaml` on each `getCourse`. `getTopic` (27-42) parses a unit's YAML files one at a time until it finds the topic.
- `answers/route.ts:24` calls `loadMockBank`, which reads every question JSON in the course (1,110 files for Calc BC) on every answer click.
- The topic page (`t/[topic]/page.tsx:25`) parses the whole bank just to count questions, and `layout.tsx:11` runs `loadCourses` on every request.
- Fix: memoise course, topic and question loaders per process (keyed by file mtime in dev), and build a `byId` index once.
- Verify: a test that counts `readFile` calls across two answer POSTs (should be 0 after the first), plus p95 time for `/api/mock-exams/[id]/answers`.

**A-2 (high). Mock exam submit is not atomic.**
- Evidence: `lib/mock-exam-submit.ts:6-24` claims the exam (sets `submittedAt`), then loops `recordAnswer` one at a time. Each call re-reads content and writes review cards.
- Any error returns `{error}` after the claim, so attempts are partly recorded and `correct` stays null. The client (`MockExam.tsx:75`) then shows "could not be submitted" even though it was.
- Fix: run claim, batch attempt insert and score in one transaction; make retries return success.
- Verify: a test that injects a failure on the 3rd answer and asserts all-or-nothing.

**A-3 (medium). Page loads write to the database.**
- Evidence: `finishMockExam` runs during server render in `c/[course]/page.tsx:22-26`, `mock-exam/page.tsx:20-23` and the report page (lines 17-27).
- `mock-exam/page.tsx:22` re-queries `activeMockExam(user.id, slug)` without the unit or challenge scope.
- Fix: expire exams in one idempotent server action or sweeper, and pass the scope.
- Verify: unit test of an expired unit test.

**A-4 (medium). AP score bands are copied three times and are the same for every course.**
- Evidence: `lib/mock-exam.ts:69`, `mock-exam/[id]/page.tsx:31`, `c/[course]/page.tsx:62`.
- Fix: one `estimateAp(course, ratio)` with per-course bands in `course.yaml`.
- Verify: `grep "0.75 ? 5"` finds exactly 1 match.

**A-5 (medium). Pages and routes read files in loops (N+1).**
- Evidence: `me/mistakes/page.tsx:16-37` reads course, topic and questions for each wrong attempt in turn. `plan/page.tsx:23-29` reads all 249 question files per request. `flashcards/rate/route.ts:20` parses every topic YAML in the course for each rating.
- Fix: use the cached indexes from A-1.

**A-6 (medium). The tutor route saves a message before it knows it can answer, and never stops on disconnect.**
- Evidence: `api/tutor/chat/route.ts:81` records the user message before the provider check (84-91), leaving orphan turns.
- `request.signal` is never passed to the loop or provider, so a closed tab keeps billing tokens.
- Fix: record the message after the provider resolves, and thread an AbortSignal through.

**A-7 (low). Request validation is hand-written in every route.**
- Evidence: the same checks appear in `attempts`, `mock-exams`, `answers`, `submit` and `frq-grades`, and the UUID regex is copied 4 times.
- Fix: shared Zod request schemas.

**A-8 (low). Any `*.ts.net` host is allowed.**
- Evidence: `request-guard.ts:17`.
- Fix: pin to the hostname in `AYC_PUBLIC_URL`.

### B. Shared UI components and design system

**B-1 (high). A badge sits above the Home headline, which the design rules ban.**
- Evidence: `app/page.tsx:39`, the pill "A friendly place to learn" with a coloured dot (`desktop-home.png`).
- Fix: delete it.
- Verify: the screenshot.

**B-2 (medium). Uppercase letter-spaced eyebrows appear in 15 places, and the CI check can't see them.**
- Evidence: `page.tsx:47`, `tutor/page.tsx:18`, `curate/page.tsx:45`, `me/page.tsx:58`, `review/page.tsx:32`, `c/[course]/page.tsx:42`, the unit page (27), topic page (33, 42), practice page (28), `ReviewCard:38`, `TutorDock:160,169`, `UnitPath:20`, `FlagReview:50`, `QueueControls:29`.
- The brief bans letter-spaced text, `tokens.md` forbids adding more eyebrows, and `scripts/check-visual-patterns.py` exempts any line containing "uppercase", so CI misses all of these.
- Fix: remove the tracking and the decorative eyebrows; keep only the factual "Topic x.y" locator without tracking; remove the uppercase exemption from the script.

**B-3 (high). Course cards always show 0% progress.**
- Evidence: `CourseCard.tsx:18` passes `value={0}`. Home shows 0% for Biology while the course page shows "20% explored" (`desktop-home.png` vs `desktop-course.png`).
- Fix: pass the course mastery from `unitProgressFor`.
- Verify: an e2e test that answers a question and expects a non-zero ring.

**B-4 (medium). En dashes render in the UI.**
- Evidence: `examWeight "8–11%"` in all four `course.yaml` files, shown on `desktop-course.png` and `desktop-unit.png`; an em dash in `layout.tsx:9`.
- Fix: write "8-11%" in the data, and add a `content:check` rule.

**B-5 (medium). UI primitives bypass the design tokens.**
- Evidence: `ui/button.tsx`, `card.tsx`, `badge.tsx` and `progress.tsx` use slate and emerald literals. `hover:bg-slate-700` and the primary-button class string are pasted inline in about 10 files instead of using the `Button` component.
- Fix: token-based `Button` variants used everywhere.
- Verify: `grep -r "slate-\|emerald-" src` returns 0.

**B-6 (medium). MCQ feedback doesn't show which answer was yours or use colour.**
- Evidence: `PracticeSet.tsx:222-224` only styles the keyed option (`border-ink bg-soft`); the wrong pick is not marked. The success and not-yet tokens go unused.
- Fix: label "Your answer" and "Correct answer" and use the success and not-yet tokens.

**B-7 (low). Spacing values break the token scale.**
- Evidence: `mb-5`, `mb-7`, `mt-7`, `space-y-12`, `sm:space-y-16` (`page.tsx:36,42,47`; `tutor/page.tsx:17`), against the scale in `tokens.md`.

**B-8 (low). The "No video picked yet" empty state takes about 260px on all 249 topics.**
- Fix: collapse it to one line.

### C. Page layouts, navigation and IA

**C-1 (high). There is no `not-found.tsx` or `error.tsx`.**
- Evidence: `desktop-not-found.png` is the default Next 404 on a white panel.
- Fix: add branded `app/not-found.tsx` and `app/error.tsx` with links back to Home and the course.

**C-2 (high). The unit-test URL dead-ends.**
- Evidence: `mock-exam/page.tsx:29` calls `if (kind !== 'mock') notFound()`; see `desktop-unit-test-launch.png`. Back, reload after submit, and bookmarks all hit a 404.
- Fix: render a launcher for unit and challenge kinds, or redirect to the unit or course page.
- Verify: an e2e test that visits the URL cold.

**C-3 (high). Home leads with a marketing hero instead of today's work.**
- Evidence: `desktop-home.png`. Due reviews, due flashcards and today's plan are missing, and Continue sits at the bottom.
- Fix: a "Today" dashboard in this order: continue, due counts, today's plan, countdown. Delete the hero.

**C-4 (medium). Three separate review systems disagree with each other.**
- Evidence: `/review` (missed questions), per-course flashcards (not in the nav) and `/me/mistakes`. The review page says "0 ready" while the course page says "360 cards due" (`desktop-review.png` vs `desktop-course.png`).
- Fix: one Review hub with a count per source.

**C-5 (medium). The tutor is only reachable from topic pages.**
- Evidence: `/tutor` is a brochure that links to the first topic of each course (`tutor/page.tsx:62-77`). Threads are stored but never listed.
- Fix: a real chat page with a topic picker and thread history.

**C-6 (medium). The mistakes page is one enormous list.**
- Evidence: `desktop-mistakes.png` is 17,788px tall; `mistakes/page.tsx:55-66` has no filter or limit.
- Fix: course filter, collapsible topics, a cap per page.

**C-7 (medium). Breadcrumbs are inconsistent.**
- Evidence: topic flashcards omit course and unit (`flashcards/page.tsx:17`); the mock launcher and report have none (`desktop-mock-launcher.png`, `desktop-report-0.png`).
- Fix: use `TopicHeader` or a shared breadcrumb on every page.

**C-8 (medium). The plan is not a daily plan.**
- Evidence: it lists each course separately with ISO dates (`plan/page.tsx:42`), suggests topic 1.1 even though it is already started, and leaves out flashcards, review and mock dates.
- Fix: a combined "today and this week" list across all four courses.

**C-9 (low). Several links and buttons point to the wrong place or say the wrong thing.**
- "Back to topic" on the course flashcard deck goes to the course (`FlashcardStudy.tsx:63`).
- "Back to AP Biology" links on `/me` are mislabelled.
- Practice has no next-topic link, and the mock launcher shows no history.

### D. Practice, exams and flashcards UX

**D-1 (high). Practice is one-shot.**
- Evidence: `PracticeSet.tsx:206` and `219` lock answered questions forever, and each topic has 8 MCQs.
- Fix: a "Practise again" option with shuffled options, keeping attempt history instead of locking.

**D-2 (high). Flashcard "due" counts are inflated and new cards come in the wrong order.**
- Evidence: `c/[course]/page.tsx:37` counts unseen cards as due (360 on day one). `flashcards/page.tsx:24-25` takes unseen cards in file order.
- Fix: report "new" and "due" separately, cap new cards at about 20 a day, and prefer cards from started topics.

**D-3 (medium). The exam timer is easy to lose and gives no warnings; flags vanish on reload.**
- Evidence: the timer is not sticky (`mobile-mock-in-progress.png`); `MockExam.tsx:80` uses `aria-live="off"` and has no warnings; the auto-submit effect at line 56 is missing dependencies; flags are client-only (line 44).
- Fix: sticky timer, announcements at 5 and 1 minutes, persist flags in the DB.

**D-4 (medium). The submit dialog has no focus handling.**
- Evidence: `MockExam.tsx:87` uses a `div role="dialog"` with no focus move, trap or Escape.
- Fix: native `<dialog>` with `showModal`.

**D-5 (medium). The mock report is hard to scan.**
- Evidence: per-question review has no correct or wrong marker; "0 minutes 1 seconds" (report page line 56); per-unit percentages come from a single question each (`desktop-report-0.png`); mock reports have no "practise weakest" call to action (line 58 only covers unit tests).

**D-6 (medium). The exam page has two h1s and the stem is hard to read.**
- Evidence: page h1 at `mock-exam/page.tsx:27` and question stem as h1 at `MockExam.tsx:81`. The stem is set in the extrabold display font, and the options are `aria-pressed` buttons rather than radios.
- Fix: put the stem in a fieldset legend in the body font and use radio inputs.

**D-7 (medium). The practice page is one long scroll with nothing to speed it up.**
- Evidence: `desktop-practice.png` is 6,344px with every rationale expanded, and there is no one-at-a-time mode or 1-4 keyboard shortcuts.

**D-8 (low). Small flashcard issues.**
- The "1" and "2" keyboard hints show on touch screens (`mobile-flashcards-back.png`).
- "A short set" copy appears next to "360 due".

**D-9 (low). Stale practice copy, and the report form can get stuck.**
- `PracticeSet.tsx:451` still says FRQs are "for you to check yourself" even though AI grading exists.
- `FlagForm` `send()` has no try/catch (114-124), so a network error leaves it stuck on "sending".

**D-10 (low). Review re-asks the identical question.**
- Evidence: `ReviewCard.tsx:46-50` shows the same option order, so the student remembers the letter rather than the idea.
- Fix: shuffle options on review.

### E. Tutor and AI grading

**E-1 (high). The tutor's stream parser drops events.**
- Evidence: `TutorDock.tsx:76-86` splits each chunk on "\n" with no buffer. A data line split across chunks is lost, including `final` and its threadId (93-95), so the next message starts a new thread.
- Fix: buffer to "\n\n" boundaries, as `provider.ts:133` already does.
- Verify: a unit test that feeds a chunk split in the middle of a line.

**E-2 (high, unverified live). Gemini tool-call history likely breaks on Gemini 3 models.**
- Evidence: `gemini.ts:26-31` rebuilds `functionCall` parts from name and args only, and `parseGeminiBlock` (52-59) drops `thoughtSignature`. Gemini 3-family models validate that signature; the default model is gemini-3.8-flash (`provider.ts:223`).
- Fix: keep the raw model parts across rounds.
- Verify: a live two-round tool call on Vertex.

**E-3 (high). Two FRQ graders disagree and one contradicts the guardrails.**
- Evidence: the tutor's check_frq mode scores rubrics (`prompt.ts:21`), while the guardrail at `prompt.ts:9` says the tutor's own answers are "not grading". The `grade_frq` tool records an attempt but stores no grade (`tools.ts:139-146`). The real grader is `lib/grading`.
- Fix: route check_frq through `gradeFrq` and persist the grade, or drop the mode; fix the guardrail.

**E-4 (medium). Tutor replies show raw markdown.**
- Evidence: plain text through `Math` (`TutorDock.tsx:164`), so `**` and lists appear literally.
- Fix: render a safe markdown subset.

**E-5 (medium). Cut-off and blocked replies look normal.**
- Evidence: `finishReason` is ignored (`gemini.ts:46-62`). A MAX_TOKENS stop (2048 cap, line 122) or a SAFETY stop is saved as a normal reply, and an empty reply shows as an empty bubble.
- Fix: surface "reply was cut off" or "blocked".

**E-6 (medium). Misconfiguration silently falls back to the mock tutor.**
- Evidence: `provider.ts:211-213` returns the mock when chatgpt is selected without a secret, and the panel then says "Mock provider" (`desktop-tutor-dock.png`).
- Fix: throw a configuration error in production.

**E-7 (medium). The model can write to the student's records.**
- Evidence: `check_answer` and `grade_frq` record attempts (`tools.ts:104,127`) with nothing but the prompt instruction to stop a hallucinated call. Such calls change mastery, streak and the review queue.
- Fix: check server-side that the answer appears in the latest user message, or tag tutor attempts `source='tutor'` and leave them out of mastery.

**E-8 (medium). Screen readers hear every streamed token.**
- Evidence: `aria-live` covers the whole transcript (`TutorDock.tsx:151`).
- Fix: announce only the final reply.

**E-9 (low). The prefilled draft shows raw IDs.**
- Evidence: "question biology-1.1-q03" (`TutorDock.tsx:18,42`).
- Fix: show an excerpt of the stem instead.

**E-10 (low). AI grade feedback is hard to match to the rubric, and the grader prompt is thin.**
- Evidence: each criterion's grade is shown without its text (`PracticeSet.tsx:388-391`). The grader prompt has no exemplar answer or AP scoring conventions (`grading/index.ts:48-51`).

### F. Tests

**F-1 (medium). e2e retries clicks until they work.**
- Evidence: `toPass` wraps clicks in `mock-exam.spec.ts` and `unit-test.spec.ts`. This hides hydration races and may POST twice.
- Fix: wait for hydration, then assert a single POST.

**F-2 (medium). No mobile e2e project.**
- Evidence: `playwright.config.ts` runs only Desktop Chrome.
- Fix: add a mobile device project.

**F-3 (medium). Key flows are untested.**
- No tests for TutorDock SSE parsing, timer expiry and auto-submit, the C-2 URL, the report page, FlashcardStudy keys, or the 404 page.

**F-4 (low). axe runs on only three pages.**
- Fix: also run it on the mock exam, flashcards, me, plan, review and curate pages.

**F-5 (low). The full-length exam path is never exercised.**
- Evidence: the `x-ayc-dev-mock-count: 4` header means the 60-question path and unit allocation never run end to end.

### G. Content

**G-1 (critical). Answer-length bias.**
- Evidence: the keyed answer is the strictly longest option in 66% of Biology MCQs, 45% in Psychology, 25% in Physics and 19% in Calc (chance is 25%).
- Fix: rewrite Biology and Psychology distractors to similar lengths, and add a `content:check` gate (fail if a course is above 35%).

**G-2 (critical). There is no lesson content.**
- Evidence: all 249 topics have `videos: []`; 169 have at most one objective; key ideas are 2 or 3 lines (`desktop-topic.png`).
- Fix: curate videos and add a 150-300 word explanation and a worked example per topic.

**G-3 (medium). The question bank is unreviewed and inconsistent.**
- Evidence: all 2,490 questions have `source: "generated"`; rationale styles vary (`desktop-report-0.png`); some stems are terse ("What effect?").
- Fix: add a reviewed flag, normalise rationales, gate on both.

**G-4 (medium). No AP-format items.**
- Missing: Physics multi-select, a Calc calculator-active section, Psychology AAQ and EBQ, and FRQs in mocks.

**G-5 (low). Filler copy.**
- Hero copy, "A little progress adds up." on every card, and the practice intro text.

### H. Docs and ops

**H-1 (medium). Formatting and lint rules are not enforced.**
- Evidence: 102 files fail `prettier --check`; CI (`ci.yml`) doesn't run it; lines reach 1,023 characters. `eslint.config.mjs` has no react-hooks or jsx-a11y plugin.
- Fix: format everything, add the Prettier check to CI, add both plugins.

**H-2 (medium). Docs are stale.**
- `architecture.md` calls the tutor bridge "a future token bridge".
- `components.md` describes TutorDock as a "Phase 5 placeholder" and CourseCard as showing 0%, and omits MockExam, FlashcardStudy, PracticeSet and ReviewCard.
- `tokens.md` has an "AWC" typo.
- The question-bank brief is duplicated in `docs/` and `docs/handoff/`.

## What would raise each score below 9 to 9
- **Code quality:** A-1 to A-5 fixed (cached content, a transactional submit, no writes during page loads, one shared estimate function).
- **Readability:** Prettier enforced in CI, no line over 120 characters, JSX split into named subcomponents.
- **Type safety:** Zod request schemas in every route, no `as never` or `!`, typecheck in CI shown passing.
- **Tests:** F-1 to F-5 done, with no retry-click loops.
- **Security and privacy:** E-6 and E-7 fixed, host pinned (A-8).
- **Performance:** A-1 and A-5 done, with answer-route p95 under 50ms.
- **Accessibility:** D-4, D-6, E-8 and B-6 fixed, plus axe on every page.
- **UI visual quality:** B-4, B-5, B-7 and B-8 fixed.
- **UI design:** B-1 and B-2 fixed and C-3 done (Home becomes a Today dashboard).
- **Navigation and IA:** C-1 to C-8 done.
- **Mobile:** single-row header, sticky timer, C-6, D-8, and a mobile e2e project.
- **Copy and content:** G-1 to G-3 fixed.
- **Feature completeness:** G-2, G-4 and D-1 done, plus FRQ sections in mocks.
- **AI tutor and grading:** E-1 to E-5 fixed and verified live.
- **Docs and ops:** H-1 and H-2 done.
- **Overall product:** all critical and high findings closed.