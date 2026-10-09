Known issues found by the supervisor before round 3 (already queued for fixing; confirm and score them, don't rediscover):
1. apps/web/src/lib/plan.ts mockExamDates counts mocks every 14 days from *today*, so the next mock slides one day later every day and never arrives until the final 7-day mock. Mocks must be anchored (e.g. counted back from the exam date) so a date stays fixed across days.
2. Mock exam Section II grading bypasses the 40-grades-a-day limit that practice grading enforces (unbounded Gemini spend by starting and submitting many full mocks).
3. apps/web/src/components/TutorChat.tsx:269-271 shows "Pick an answer first." under the composer whenever the draft is empty, even when no question is pending.
4. claimMockExam in packages/db/src/mock-exams.ts is exported but used only by tests.
5. CI e2e on main is red: e2e/frq-grading.spec.ts waited 5s for the AI grade heading on the slow runner; a fix waiting for the 201 grade response is on branch r2-ci.
