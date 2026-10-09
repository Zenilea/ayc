# AYC review, round 2 (HEAD d024072)

## Scores
| # | Dimension | Score | Justification |
|---|---|---|---|
| 1 | Code quality | 6 | The submit is now transactional and content is cached, but the paced planner is dead code, review errors can break the submit transaction, and caching still stats every file on every call. |
| 2 | Readability | 5 | Prettier is enforced, but `PracticeSet.tsx` is 977 lines with 8 components, 69 lines exceed 120 characters, and one prompt line is 884 characters (`grading/index.ts:127`). |
| 3 | Type safety | 7 | Typecheck passes and most routes use Zod schemas. An `as never` remains (`mock-exam/page.tsx:77`), the tutor route hand-validates, and web types depend on a prebuilt db `dist`. |
| 4 | Tests | 6 | 419 unit tests and 20 e2e specs. The mobile project runs one spec, and the timer, auto-submit, answer race and real plan logic are untested. |
| 5 | Security and privacy | 8 | Host is pinned, auth fails closed, tutor writes are tagged and gated on the student's stated answer. The mock provider is still allowed in production. |
| 6 | Performance | 6 | Every bank lookup does a readdir plus 111 stats (Calc). The mistakes page awaits sequentially per wrong attempt, and the plan loops courses sequentially. |
| 7 | Accessibility | 7 | Native dialog, fieldset radios, sr-only announcements. Mobile nav "Me" has the accessible name "My learning", and hint markup is jammed. |
| 8 | UI visual quality | 6 | Consistent tokens. "Still learning1" text collision, grids of zero tiles, a top-coloured border on every card, off-scale `py-7`/`py-9`. |
| 9 | UI design | 5 | Banned pill above course headlines; the topic page buries the main action under 1,800px; the practice wall. |
| 10 | Navigation and IA | 5 | Tutor is missing from nav, the plan is wrong, Review hides new cards, mistakes are jumbled, breadcrumb roots are inconsistent. |
| 11 | Mobile | 5 | Search box is about 70px wide, practice is 10,146px tall, the official-links card comes first, and keyboard hints show in the touch screenshots. |
| 12 | Copy and content | 5 | Lessons exist and the length bias is fixed. The bank is unreviewed, rationales are inconsistent, Calc examples are spoiled, and filler copy remains. |
| 13 | Feature completeness | 5 | Lessons, repeat practice and AI FRQ grading exist. No videos, no FRQ or stimulus items in mocks, and the plan is not paced to the exam. |
| 14 | AI tutor and grading | 6 | Stream, signatures, finishReason and write guards are fixed. The grader is uncalibrated, there is no grading on siwc, and parallel tool calls are mishandled. |
| 15 | Docs and ops | 7 | Strong ops, security and decisions docs. Decision 38 is unenforced, the content guide is stale, the brief is duplicated. |
| 16 | Overall product | 5 | Usable daily now, but the plan and Review lie about what to do today, and content quality is unproven. |

## Round 1 follow-up
- A-1 partly fixed: mtime-keyed cache and `byId` (`packages/content/src/index.ts:27-50,184-200`), but every call still readdirs and stats each file (166-180).
- A-2 fixed: one `db.transaction` (`mock-exam-submit.ts:17-63`). New caveat in A-1 below.
- A-3 fixed: `finishMockExam` is called only from API routes (grep: `mock-exams/route.ts:40`, `answers`, `flags`, `submit`).
- A-4 fixed: `estimateApScore` with per-course `scoreBands` in `course.yaml` (`curation-scripts.test.ts:116`).
- A-5 partly fixed: `me/mistakes/page.tsx:42-66` still awaits getCourse, getTopic and getQuestions per attempt; `plan/page.tsx:40-50` loops courses sequentially.
- A-6 fixed: the message is recorded after the provider resolves, and the abort signal is threaded through (`api/tutor/chat/route.ts:158-189`).
- A-7 partly fixed: `lib/api-schemas` is used in 10 routes; `tutor/chat/route.ts:71-77` still hand-validates.
- A-8 fixed: `request-guard.ts:33-37` allows only the `AYC_PUBLIC_URL` hostname.
- B-1 fixed on Home, but a new banned pill appears on course cards (B-1 below).
- B-2 fixed: 0 uppercase or tracking matches in `src`.
- B-3 fixed: Home shows 2%, but the metrics conflict (B-3 below).
- B-4 fixed: "8-11%", and 0 en dashes in content.
- B-5 fixed: 0 slate, emerald or gray literals.
- B-6 fixed: "Your answer" and "Correct answer" labels with colours (`desktop-practice.png`).
- B-7 partly fixed: `c/[course]/page.tsx:67` (`py-7 sm:py-9`) and `AppShell.tsx:111` (`py-7`).
- B-8 fixed: one line, "No video picked yet".
- C-1 fixed: branded 404 (`desktop-not-found.png`).
- C-2 fixed: the unit-test URL renders a launcher (`desktop-unit-test-launch.png`).
- C-3 fixed: Home is a Today dashboard.
- C-4 partly fixed: the hub exists, but new flashcards are invisible to it (C-2 below).
- C-5 partly fixed: `/tutor` has a topic picker and thread list, but no nav entry (`AppShell.tsx:35-80`).
- C-6 partly fixed: filter, pages of 8 and collapsible groups, but jumbled order (C-4 below).
- C-7 partly fixed: breadcrumbs on most pages, but roots are inconsistent and the course page has none.
- C-8 partly fixed: a combined list exists, but it is not paced and the mock date is broken (C-1 below).
- C-9 not verified: a next-topic link and launcher history now exist; "Back to topic" was not checked.
- D-1 fixed: "Practise again" with `shuffleForRound` (`PracticeSet.tsx:743-772`).
- D-2 fixed: "20 new today · 0 due".
- D-3 fixed: sticky timer (`MockExam.tsx:290`), threshold warnings (191-198), flags persisted through the flags route.
- D-4 fixed: `<dialog>` with `showModal` (`MockExam.tsx:282,397`).
- D-5 partly fixed: markers, "1 s" and the weakest-topic CTA are in, but rows are unsorted and the CTA is meaningless (D-2 below).
- D-6 fixed: fieldset, legend and radios (`MockExam.tsx:305-326`).
- D-7 partly fixed: a one-at-a-time toggle exists, but the default is still a 6,792px wall.
- D-8 partly fixed: `pointer-coarse:hidden` (`FlashcardStudy.tsx:204,214`), but hints still show in `mobile-flashcards-back.png` and collide with the label text.
- D-9 not verified: the practice copy is updated; `FlagForm` error handling was not checked.
- D-10 not verified.
- E-1 fixed: `lib/tutor/client-stream.ts` plus `test/tutor-client-stream.test.ts`.
- E-2 fixed in code (rawPart kept, `gemini.ts:58-62,119-127`); not verified live.
- E-3 partly fixed: "Check my FRQ" mode remains in the tutor alongside `lib/grading`; consolidation not verified.
- E-4 fixed: `TutorMarkdown`.
- E-5 fixed: `gemini.ts:131-140`; `TutorChat.tsx:283-285`.
- E-6 partly fixed: production throws for chatgpt without a secret (`provider.ts:271`), but `AYC_TUTOR_PROVIDER=mock` is accepted in production (284-289).
- E-7 fixed: `source: 'tutor'` plus the stated-answer check (`tools.ts:249-270`); attempts are excluded from mastery and review (`attempts.ts:66-85`).
- E-8 fixed: sr-only completed announcement (`TutorChat.tsx:240`).
- E-9 fixed: the draft uses a question excerpt (`TutorChat.tsx:36-38`).
- E-10 partly fixed: criterion text is shown and the prompt states AP conventions, but there are no exemplars or scoring notes.
- F-1 fixed: no `toPass` or `waitForTimeout` in e2e.
- F-2 partly fixed: the mobile project matches only `mobile-core.spec.ts` (`playwright.config.ts:28-30`).
- F-3 partly fixed: stream, flashcard and expiry tests added; no MockExamTaker timer or auto-submit test.
- F-4 fixed: `accessibility.spec.ts` iterates pages (not run).
- F-5 fixed: `full-mock-exam.spec.ts` (not run).
- G-1 fixed in data: longest-option rate is Biology 24.2%, Calc 18.9%, Physics 25.0%, Psych 27.1%. Nothing enforces it (H-1 below).
- G-2 partly fixed: lessons of 152-222 words and one example per topic; 0 videos; Calc has 1 objective in 101 of 111 topics.
- G-3 not fixed: 2,490 of 2,490 are "generated", with no reviewed flag; rationale styles are mixed (G-1 below).
- G-4 not fixed.
- G-5 partly fixed: the hero is gone; "Every step is a chance to understand something new." remains.
- H-1 partly fixed: Prettier runs in CI; no react-hooks or jsx-a11y plugins; 69 lines over 120 characters.
- H-2 partly fixed: `components.md` is current; the content guide is stale and the brief is duplicated (H-3 below).

## Findings

### A. Data, API and server code
**A-1 (medium).** A review error poisons the mock submit transaction.
- Evidence: `attempts.ts:72-85` wraps `reviewAnAttempt` in try/catch "so recording never fails". `mock-exam-submit.ts:41-50` calls it with `db: tx`. In Postgres and PGlite, a failed statement aborts the transaction, so the next `saveMockExamScore` fails and the whole submit rolls back with a 500.
- Fix: wrap the review in a nested `tx.transaction` (savepoint), or schedule reviews after commit.
- Verify: a unit test that makes `reviewAnAttempt` throw a SQL error during submit and asserts the score is saved.

**A-2 (medium).** The content cache still costs a readdir plus N stats per call, and the mistakes page loads sequentially.
- Evidence: `packages/content/src/index.ts:166-180` (111 stats for Calc on every answer POST and bank lookup). `me/mistakes/page.tsx:42-66` awaits per wrong attempt.
- Fix: in production, treat content as immutable (no stat after the first load), keep stamps in dev only, and resolve the mistakes data in one batched pass from `getQuestionBank().byId`.
- Verify: count `stat` calls across two answer POSTs (expect 0); time `/me/mistakes` with 200 wrong attempts.

**A-3 (medium).** Mock answer saves can arrive out of order.
- Evidence: `MockExam.tsx:200-228` fires a POST per click with no sequencing. Changing B to C quickly can leave B stored.
- Fix: send a per-question client sequence number and ignore stale writes server-side, or serialise saves per question.
- Verify: a route test with two out-of-order POSTs.

**A-4 (low).** Type escapes and hand validation remain.
- Evidence: `mock-exam/page.tsx:77` (`as never`); `tutor/chat/route.ts:71-77`.
- Fix: type `safeExamPayload`; add a `tutorChatRequestSchema`.
- Verify: `grep -rn "as never" src` returns 0.

### B. Shared UI components and design system
**B-1 (medium).** A badge sits above the headline on course cards.
- Evidence: an "8 units" pill above "AP Biology" (`desktop-home.png`, `mobile-home.png`).
- Fix: move the unit count into the line under the title.
- Verify: screenshot, plus a gate rule.

**B-2 (medium).** Flashcard key hints collide with labels and show on touch.
- Evidence: "Still learning1" and "Got it2" (`desktop-flashcards-back.png`, `mobile-flashcards-back.png`; `FlashcardStudy.tsx:203-216`). The `{' '}` is trimmed inside the inline-flex button.
- Fix: a `<kbd>` with `ml-2`, `aria-keyshortcuts` on the button, and test `pointer-coarse` in the mobile project.
- Verify: mobile e2e asserts the hint is hidden.

**B-3 (medium).** Three undefined progress metrics conflict.
- Evidence: Home "2% mastery", course "18% explored", Unit 1 ring "9%", /me "0 topics mastered" (`desktop-home.png`, `desktop-course.png`, `desktop-me.png`).
- Fix: one mastery definition in `lib/progress.ts`, used everywhere, with a one-line explanation.
- Verify: an e2e test asserting the same number on Home and the course page.

**B-4 (low).** Progress bars use ink, not the success token.
- Evidence: Daily goal and practice bars (`desktop-home.png`, `desktop-topic.png`) against the "calm green for success" rule in tokens.md.
- Fix: use the success token.

**B-5 (low).** Off-scale spacing remains.
- Evidence: `c/[course]/page.tsx:67`, `AppShell.tsx:111`.
- Fix: use scale values and extend the visual gate to catch them.

**B-6 (low).** Disabled primary buttons are pale grey with white text.
- Evidence: "Check my answer" and "Send" (`desktop-practice.png`, `desktop-tutor.png`).
- Fix: a secondary disabled style with readable text, plus a hint about why the button is disabled.

### C. Page layouts, navigation and IA
**C-1 (high).** The study plan is not a plan.
- Evidence:
  - `plan/page.tsx:66-77` adds one unseen topic per course per day, whatever the exam date.
  - Lines 80-91 put a mock exam in every course at today+6, so it never arrives (`desktop-plan.png` shows 4 mocks on Sun Oct 11).
  - Started but failed topics (Lipids, 0 of 2) disappear from the plan.
  - `makeCoursePlan` (`lib/plan.ts`, pacing to the exam with a 14-day buffer) is referenced only by `plan.test.ts`.
- Fix: build the page from `makeCoursePlan` plus weak started topics, due reviews and new-card quotas, and put mocks on fixed calendar dates.
- Verify: a page-level test with a fixed `today`, plus a mastery fixture.

**C-2 (high).** Review and Home hide new flashcards and mislabel the notebook.
- Evidence: `desktop-review.png` says "Nothing is due right now" and shows 0 for every deck. `desktop-flashcards-due.png` shows "20 new today". `app/page.tsx:151-154` puts "38 mistake notebook" under "Due today".
- Fix: show "new" and "due" per deck, and move the notebook out of "Due today".
- Verify: an e2e test on a fresh user expects "20 new".

**C-3 (medium).** The tutor is missing from navigation, and a mobile label mismatches.
- Evidence: `AppShell.tsx:35-80` has no `/tutor` link. The mobile "Me" link has the aria-label "My learning" (WCAG 2.5.3).
- Fix: add a Tutor nav item, and make the visible text part of the accessible name.

**C-4 (medium).** The mistakes page is jumbled.
- Evidence: groups run Bio U1, U4, U6, U7, Calc U2, Calc U1, Bio U3 (`desktop-mistakes.png`; `mistakes/page.tsx:68-88` sorts by recency under unit headings). An empty "Free response" heading appears inside groups.
- Fix: sort by course and unit (or drop unit headings when sorting by recency), and hide empty sections in `PracticeSet`.

**C-5 (medium).** The unit page has no progress.
- Evidence: `desktop-unit.png` has no per-topic started or mastery state, while the course page says "5 of 7 topics started".
- Fix: a per-topic status and mastery chip.

**C-6 (medium).** The topic page hierarchy is backwards.
- Evidence: objectives come after the lesson; key ideas restate the lesson; Flashcards gets a whole card for one link; the practice CTA is last, at about 1,800px (`desktop-topic.png`).
- Fix: objectives first, then lesson, then practice CTA, then key ideas collapsed, with flashcards inline in the CTA row.

**C-7 (low).** Breadcrumb roots are inconsistent.
- Evidence: "Today" appears only on the plan and the unit-test launcher; the topic crumb is a bare "1.1"; the course page has none.
- Fix: one shared rule.

**C-8 (low).** The Continue card repeats the course and disagrees with the plan.
- Evidence: Continue shows "AP Biology" twice and says Lipids, while the plan says Carbohydrates (`desktop-home.png`).

**C-9 (low).** Search is topics only and its snippets repeat the title; the header box drops the query.
- Evidence: `desktop-search.png`.
- Fix: index questions and flashcards, and prefill the query.

### D. Practice, exams and flashcards UX
**D-1 (medium).** The practice wall.
- Evidence: 6,792px desktop and 10,146px mobile. All rationales are expanded, and each item repeats "Not quite. The answer is D. Read the notes above…" (`PracticeSet.tsx:452-462`). The mobile "Official practice" card sits above the set (`mobile-practice.png`).
- Fix: one-at-a-time by default, rationale only for the chosen and keyed options with "show all", drop the closing sentence, and put official links last.

**D-2 (medium).** The mock report shows unsorted units and a meaningless CTA.
- Evidence: units appear in the order 4, 6, 7, 3; "Practise your weakest topic" shows when every row is "too few to estimate" (`desktop-report-0.png`, `desktop-report-1.png`).
- Fix: sort by unit, show correct/total, and hide or rephrase the CTA when the sample is too small.

**D-3 (medium).** The flashcard back hides the prompt.
- Evidence: `desktop-flashcards-back.png` shows only the answer.
- Fix: keep the prompt visible above the answer.

**D-4 (low).** The mock launcher has two equal primary buttons, and Recent exams shows no scores.
- Evidence: `desktop-mock-launcher.png`.
- Fix: make the full-length session primary and show the score and estimate per row.

**D-5 (low).** Question-grid cells touch, with no gap (`desktop-mock-in-progress.png`). On mobile, Submit and the grid sit below the question.

### E. Tutor and AI grading
**E-1 (medium).** No FRQ grading when the tutor runs on ChatGPT.
- Evidence: `grading/index.ts` `gradeFrq` throws `GradingProviderUnsupportedError` for `siwc`.
- Fix: separate `AYC_GRADER_PROVIDER` config that defaults to Vertex.
- Verify: a unit test with tutor=chatgpt plus Vertex credentials grades successfully.

**E-2 (medium).** The grader is uncalibrated.
- Evidence: three one-line criteria and no scoring notes or exemplars (`desktop-practice-frq-graded.png`). The whole prompt is one 884-character line (`grading/index.ts:127`). There is no golden-set evaluation.
- Fix: per-criterion acceptable and unacceptable examples in the question JSON, and a scripted 20-answer evaluation with a tolerance threshold.

**E-3 (medium, not verified live).** Parallel tool calls are split into separate turns.
- Evidence: `gemini.ts:46-84` pushes each `function_call` as its own model content and each response as its own user content. Gemini expects parallel calls in one model turn and the responses grouped in one user turn.
- Fix: group consecutive calls and responses.
- Verify: a live two-call round on Vertex.

**E-4 (low).** The AI grade label reads "criterion.: 1 of 1 points".
- Evidence: `PracticeSet.tsx:678-679`.
- Fix: strip the trailing period, pluralise correctly, and lay out score and criterion as two columns.

**E-5 (low).** The mock provider and mock grader are allowed in production.
- Evidence: `provider.ts:284-289`. `mockGrade` gives full credit when the answer shares any one word with the criterion.
- Fix: refuse `mock` when `NODE_ENV=production`.

**E-6 (low).** Tutor page details.
- Evidence: the topic select omits the course and truncates on mobile ("Hydrog", `mobile-tutor.png`); "Mock provider, deterministic replies" is shown in the UI.
- Fix: grouped `<optgroup>` by course, and hide the provider line unless it is non-default.

### F. Tests
**F-1 (medium).** The mobile project runs one spec.
- Evidence: `playwright.config.ts:28-30`.
- Fix: run flashcards, mock exam, practice and tutor dock on Pixel 7.

**F-2 (medium).** No tests for the exam timer, auto-submit, answer race or real plan output.
- Evidence: only `lib/plan.test.ts` covers the unused `makeCoursePlan`.
- Fix: a component test with fake timers, plus a plan page test.

**F-3 (low).** No test for review failure inside the submit transaction (see A-1).

**F-4 (low).** No content test for decision 38 or the rationale format.

### G. Content
**G-1 (high).** The question bank is unreviewed and inconsistent.
- Evidence:
  - 2,490 of 2,490 questions are `source: "generated"`.
  - Rationales without a "Correct:" or "Not quite:" prefix: Biology 1,280 of 1,920, Calc 1,731 of 3,552.
  - `desktop-report-0.png` shows three rationale styles in four questions.
  - Trivial distractors: "ran out of activation energy and recovered fully" against a stem saying activity does not recover; "No virus can use DNA".
  - 348 Biology distractors use absolute words.
- Fix: a `reviewed` flag, one rationale format, and a distractor-plausibility pass, gated in `content:check`.

**G-2 (high).** Calc worked examples are spoiled.
- Evidence: in 36 of 111 Calc topics the example's math appears in the lesson. In 2.5 the lesson solves 4x^3-2x^2+5x-7, which is the example, and repeats the negative-exponent caveat three times (`desktop-calc-topic.png`).
- Fix: a new example per topic, de-duplicated lessons, and a check that the example's math is not in the explanation.

**G-3 (medium).** Teaching depth is thin.
- Evidence: about 180-200 words and one example per topic; no diagrams; 0 videos; 101 of 111 Calc topics have one objective; Calc averages 2.2 key ideas.
- Fix: two or three graded examples per Calc and Physics topic, and figures where the CED is visual.

**G-4 (high).** No FRQ sections or AP stimulus items in mocks.
- Evidence: `desktop-report-0.png` says the estimate excludes free response.
- Fix: FRQ section graded through `lib/grading`, and stimulus-set MCQs.

**G-5 (low).** Filler copy.
- Evidence: "Take it one unit at a time. Every step is a chance…" (`desktop-course.png`); "Nothing to do right now is a good sign." (`desktop-review.png`).

**G-6 (low).** FRQ stems run (a), (b) and (c) inline in one bold paragraph (`desktop-practice.png`). Render the parts as a list.

### H. Docs and ops
**H-1 (medium).** Decision 38 is unenforced.
- Evidence: `docs/decisions.md:40` sets a 30% maximum; `packages/content/bin/content-check.ts` has no option-length check.
- Fix: add it, and fail CI.

**H-2 (medium).** Lint and readability.
- Evidence: no react-hooks or jsx-a11y plugins (`eslint.config.mjs`); 69 lines over 120 characters, max 884; `PracticeSet.tsx` is 977 lines.
- Fix: add both plugins, a max-len rule for non-JSX code, and split `PracticeSet` into McqItem, FrqItem and FlagForm files.

**H-3 (low).** Stale and duplicated docs.
- Evidence: `docs/content-guide.md` omits lesson, example, flashcards and `mockExam`/`scoreBands`. `docs/question-bank-brief.md` and `docs/handoff/question-bank-brief.md` are duplicated and now differ.

**H-4 (low).** Web types depend on a prebuilt db `dist`.
- Evidence: `tsc --noEmit` in `apps/web` showed 14 false errors (for example `setMockExamFlag`) until `pnpm typecheck` rebuilt `dist`.
- Fix: TypeScript project references or `paths` pointing to the source.

## What would raise each score below 9 to 9
- **Code quality:** A-1 to A-3 fixed, plan built on `lib/plan.ts`, dead code removed.
- **Readability:** H-2 done; no file over about 400 lines; no line over 120 characters outside JSX strings.
- **Type safety:** A-4 and H-4 done; Zod schemas on every route.
- **Tests:** F-1 to F-4 done, with e2e shown green on both projects.
- **Security and privacy:** E-5 done.
- **Performance:** A-2 done, with answer-route p95 under 50ms measured.
- **Accessibility:** C-3 label fix, B-2 and B-6 done, jsx-a11y lint clean, axe run green on mobile.
- **UI visual quality:** B-2 to B-6 done; consistent card treatment.
- **UI design:** B-1, C-6 and D-1 done; Home tiles collapse zero states.
- **Navigation and IA:** C-1 to C-9 done.
- **Mobile:** mobile header fits the search, D-1 mobile ordering fixed, F-1 done.
- **Copy and content:** G-1, G-2, G-5 and G-6 done, with a reviewed flag on most items.
- **Feature completeness:** G-3 and G-4 done, videos curated, plan paced to exam dates.
- **AI tutor and grading:** E-1 to E-3 done, verified live with a grader evaluation set.
- **Docs and ops:** H-1 and H-3 done.
- **Overall product:** every high finding closed, and a week of real use without the plan or Review misleading the student.
