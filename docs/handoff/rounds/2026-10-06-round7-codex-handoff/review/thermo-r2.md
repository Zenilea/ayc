FULL REVIEW

1. Verdict: BLOCK

Two defects can lose a student's work or leave grading stuck for good. First, Section II text is saved only on blur, so a timer auto-submit throws away whatever the student is still typing (Q-1). Second, the mock submit is split across two writes; a failure between them leaves the free-response questions with no grade record, and later submits never repair it (Q-2). The structural cause is the same throughout. The mock exam has no typed model: `section` and `kind` are plain text columns and `frqGrades` is a bag of optional fields. Exam-length and duration rules, the step that moves an expired Section I into Section II, and the session payload are each copied across routes and pages. Shared measures (topic mastery, the topic list, which questions are usable) are rebuilt on every page instead of computed once.

2. Findings

Q-1 blocker, cat 7. `apps/web/src/components/MockExamTaker.tsx:141-167,196-222`, `MockExamFrqSection.tsx:77-78`. Observed: the only call to `saveFrqAnswer` is `onAnswerBlur`. Auto-submit (`:220-222`) waits for `pendingSaves`, but the text being typed was never queued, so it is lost at the Section II deadline. The server's 30s grace period would have accepted the save. Remedy: save on change with a debounce, and have `submit()` save the active draft before waiting on `pendingSaves`.

Q-2 blocker, cat 7. `app/api/mock-exams/[id]/submit/route.ts:54-70`, `lib/mock-exam-submit.ts:18-62`. Observed: the transaction commits `submittedAt` and `correct`. After it, the route reads the exam again and calls `markFrqMockGradesPending` in a separate statement. If that step fails, the check at `:27-28` (`submittedAt && correct !== null`) returns early on every retry, so the questions never get a grade record. This is what feeds the queued claim issue, but it is a separate fault. Remedy: write the pending grade map in the same UPDATE as `claimMockExam`, and have `finishMockExam` return the claimed row. That deletes `markFrqMockGradesPending` and the re-read at `:62`.

Q-3 high, cat 5. `packages/db/src/schema.ts` (the `section` and `frqGrades` columns), `mock-exam/page.tsx:110,113`, `[id]/page.tsx:55,61,64`. Observed: `section` and `kind` are untyped text, which forces the `as 'mock'|'unit'|'challenge'` cast and the `section==='frq'?'frq':'mcq'` coercion. `frqGrades` is all optional fields, which forces `?? 0` and `grade.pendingAt &&` fallbacks. Remedy: `.$type<'mcq'|'frq'>()` on those columns, plus a discriminated union for grades (pending / graded / failed). Export it and use it in the `saveFrqMockGrade` signature in place of `(typeof mockExams.$inferSelect)['frqGrades'][string]`.

Q-4 high, cat 6/2. Observed:
- The half-length rule `length==='half'?ceil(x/2):x` appears 9 times: `api/mock-exams/route.ts:56,84,120,127,137`, `answers/route.ts:44`, `submit/route.ts:42`, `mock-exam/page.tsx:149-159`.
- The step that moves an expired Section I into Section II is copied in `route.ts:51-63`, `answers/route.ts:37-49` and `submit/route.ts:35-53`.

Remedy: one `mockExamSpec(course, length)` and one `advanceExpiredSection(exam)` in lib. Store the Section II duration when the exam is created, so `startFrqSection` no longer needs the bank; that removes three bank loads.

Q-5 medium, cat 6/5. `route.ts:66-80,151-167`, `mock-exam/page.tsx:107-121`, `MockExamTaker.tsx:16-38`. Observed: the session payload is built three times, and the client type is declared again by hand. The production launchers ignore the POST payload (`MockExamLauncher.tsx:33-38,81-84`); only tests read it. Remedy: one `examSession(exam, bank)` whose return type is MockExamTaker's prop type, or shrink the POST response to `{id, resumed}`.

Q-6 medium, cat 1/6. `packages/content/src/schema.ts:134-145`, `lib/mock-exam.ts:75-188`, `route.ts:91-98`. Observed: `Question` is not a discriminated union. As a result, the guard `kind==='mcq'&&answer&&options?.length` appears 15 times. `selectMockQuestions`, `selectMockFrqs` and `selectUnitQuestions` are near copies of each other. Remedy: use `z.discriminatedUnion('kind')` and one `pickByUnit(units, pool, count, seen)`; the three selectors and the guards go away.

Q-7 medium, cat 3/7. `lib/progress.ts:63-93` vs `111-150`, and `153-170`. Observed:
- `unitProgressFor` rebuilds `topicProgressFor`.
- `c/[course]/page.tsx:36-37,99` runs three passes one after another, each resolving the user and querying again.
- `app/page.tsx:56,170` computes topic progress twice per course.
- `lib` imports a type from `components/UnitPath`, which inverts the layers.

Remedy: keep only `courseTopicProgress` (unit, started, mastery per topic) and compute unit rings, the started count and course mastery as pure reductions of it.

Q-8 medium, cat 6. `app/page.tsx:49-80`, `plan/page.tsx:41-79`. Observed: the Home and Plan pages repeat the topic flattening, the `PlanTopic` mapping and the flashcard queue. Topic flattening now appears 13 times (9 at base) and `topicId.split('.')[0]` 23 times. `PlanTopic.mastered` duplicates `mastery>=1`, and `started` and `mastery` are optional for no reason (`plan.ts:6-8`). Remedy: add `getCourseTopics` and `unitOf` to `packages/content`, and one `loadStudyState(user, course)` for both pages.

Q-9 medium, cat 9. `packages/db/src/index.ts:36-45`. Observed: when the test env var `AYC_TEST_DB_TEMPLATE` is set, it silently overrides `AYC_DATA_DIR` and skips migrations in the production `getDb`. Remedy: have `test/use-db-template.ts` set `globalThis.__aycDb` directly and delete the branch. Separately, `export { sql }` (`index.ts:20`) exists only for `mock-exam-submit.test.ts:10`.

Q-10 medium, cat 5. `packages/db/src/mock-exams.ts:241-279`, `api-schemas.ts:55`. Observed: `sequenceOrDb?: number|AycDb` is an overloaded positional parameter, with conditional spreads to match. MCQ writes may skip the sequence (and with it the ordering guard), while FRQ writes require it. Remedy: make the sequence required and delete the overload.

Q-11 medium, cat 7. `mock-exams.ts:173,233`, `[id]/page.tsx:58,257`. The 180_000 constant is observed in three places. Inferred race: `saveFrqMockGrade` has no claim guard, so after a stale reclaim the original `after()` worker and the retry both write their grade. The "cannot reroll" comment is therefore false. Remedy: share the constant, and use `pendingAt` as a claim token in the grade write's WHERE clause.

Q-12 medium, cat 6. Observed: `PracticeItemShared.tsx:78` (`renderFrqStem`) and `MockExamFrqSection.tsx:7` (`splitFrqStem`) split FRQ stems with different regexes, so the same stem renders differently in practice and in the mock. Remedy: reuse `renderFrqStem`.

Q-13 medium, cat 2/6. Observed: the FNV hash in `PracticeSet.tsx:24-52` and `shuffleOptions` plus the `shuffleOnMount` flag and effect (`McqItem.tsx:37,61-64`, used only by ReviewCard) are two shuffle mechanisms. Both avoid the unchanged order separately. Remedy: one seeded shuffle; delete the flag and the effect that reorders options after mount.

Q-14 medium, cat 5. Observed: `attemptId` and `grade` live both on `ResumedAnswer` and on `reveal` (`practice-types.ts:33-62`), and `FrqItem.tsx:44-51` reconciles them with `??` chains. `correct: boolean|null` stands in for a kind field. Remedy: `ResumedAnswer = {questionId, answer, reveal}`, discriminated by `reveal.kind`.

Q-15 medium, cat 6/8. Observed: in `MockExamTaker.tsx:103-167` the MCQ and FRQ save paths are copies with different semantics, and the shared `saving` flag is cleared by whichever save finishes first. `beginMockExamSubmit` and `shouldAutoSubmitMockExam` (`mock-exam-time.ts:18-29`) are one-line wrappers that exist only for tests. Remedy: a `useSequencedSaves(examId)` hook with `save` and `flush`.

Q-16 low, cat 9. Observed: `mock-exam.test.ts:126-169` rebuilds the component's auto-submit wiring from helpers, so it passes even with Q-1 present. `plan/page.test.ts` tests `lib/plan`, not the page. Remedy: a component or e2e test with a short deadline that checks the typed FRQ text was saved.

Q-17 low, cat 3/6. Observed: `grading/index.ts:41-73` copies the Gemini branch of tutor `resolveProvider` (`tutor/provider.ts:295-305`). `gradeFrq` then resolves the model and credentials again (`:277-283`), and the production mock guard appears twice (`:53`, `:268`).

Q-18 low, cat 2/6. Observed: in `[id]/page.tsx` the check at `:31-37` is dead because `:38` covers it; the per-unit and per-topic loops (`:78-124`) are copies; the page recomputes values that `scoreAnswers` already returns; and the UUID regex at `:26` duplicates `uuidSchema`.

Q-19 low, cat 4/3. Observed: `MockExam.tsx` is now a pure re-export barrel, and `PracticeSet.tsx:13-22` re-exports types. `lib/practice-questions.ts:6` imports types from `components`. Remedy: move the practice types into lib and import from the modules that define them.

Q-20 low, cat 3. `search.ts:190-195`. Inferred: the index is cached for the life of the process, independent of the content package's file-stamp invalidation, so it goes stale in dev. The dedupe at `:85-92` appears unable to fire, since each topic produces one lesson and one flashcard entry. Separately, `gemini.ts` `geminiContents` handles untyped input with nested while loops; mapping each item to a part and then merging neighbours would be simpler.

3. Scores
- Code quality, 4/10: two data-integrity defects sit in the newest, highest-risk flow.
- Readability, 5/10: the components read cleanly, but the routes are chains of nested ternaries copied between files.
- Modularity and abstraction, 4/10: the shared models are missing (exam spec, session payload, course topics, progress), so every caller rebuilds them.
- Type and boundary cleanliness, 3/10: text columns, grades made of optional fields, casts, an overloaded parameter, and a test env var in production code.
- Test quality, 5/10: database-backed route tests are solid, but the client tests copy the wiring and miss the Section II save loss.

Verified by reading the files at HEAD 4860811 with `git diff`, `sed` and `cat`, and confirming duplication counts with `grep`/`git grep` against d024072. I could not run vitest because this checkout has no `node_modules`, and I did not install them (read-only), so all runtime behaviour above is inferred from the code.
