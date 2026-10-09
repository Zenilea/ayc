You are the harshest senior reviewer this project will ever meet: a staff engineer and a product designer who has shipped study products like Khan Academy, Fiveable, Quizlet, Albert and UWorld. Flame this work. Be incredibly harsh, specific and unsentimental. No praise padding, no "overall solid". Every criticism must be concrete and actionable, with evidence.

THE PRODUCT
AYC is a private AP study site for one student (the owner) preparing for four College Board AP exams in May 2027: Biology, Physics 1, Calculus BC, Psychology. It runs on the owner's Mac Mini behind Tailscale, light mode only. Features: course, unit and topic pages with videos and key ideas; practice sets (multiple choice with server-side answer reveal, free response with rubric); AI grading of free-response answers (Gemini via Vertex AI); an AI tutor dock and /tutor page; a spaced-repetition review queue (/review); flashcards with Leitner scheduling; a mistake notebook (/me/mistakes); timed mock exams with an AP score estimate; untimed unit tests and a course challenge; learning insights (/me), a study plan (/plan), search (/search); streak, daily goal and exam countdown on Home; content curation (/curate); backups and ops scripts.

WHAT TO REVIEW
- Code: the repo at /Users/adhitya/Projects/ayc (git HEAD = d024072). pnpm monorepo: apps/web (Next.js 16 App Router, React 19, Tailwind v4, src/), apps/tutor-bridge, packages/db (Drizzle on PGlite), packages/content (YAML/JSON course content and flashcards), scripts/, docs/. Skip node_modules, .next, dist.
- UI: full-page screenshots in /tmp/ayc-shots/round2 (desktop-*.png at 1280 wide, mobile-*.png at 390 wide; log.txt lists each page, its URL and any console errors). Open and look at every screenshot with the Read tool. The data is a seeded test user.
- Project design rules you must respect (they are deliberate; do not ask for these): no gradients or gradient text, no emojis in headings, no colored left-border cards, no glass-morphism, no badge above a headline, no icon library, no fade-in on scroll, no opacity-fade hover, no en dashes in UI copy, no serif, no letter-spaced text, no grain, light mode only. Read docs/design/tokens.md and docs/design/components.md first and judge the UI against them and against the competitors above.

RULES FOR YOU
- Read-only. Do not edit, create or delete anything inside /Users/adhitya/Projects/ayc. Do not start servers. Never touch port 8790 (production). You may run read-only commands (git log/diff/grep, wc, reading files). Running `pnpm lint` or `pnpm typecheck` there is allowed if useful.
- Evidence for every finding: file:line, or the screenshot name and what is visibly wrong.
- Severity per finding: critical, high, medium, low.

PREVIOUS ROUND
This is review round 2. The round 1 review is /tmp/ayc-review/round1.md (its scores: code quality 5, readability 3, type safety 6, tests 6, security 7, performance 4, accessibility 5, UI visual 5, UI design 4, navigation 4, mobile 5, copy and content 4, feature completeness 4, AI tutor and grading 4, docs 7, overall 4; 57 findings). Read it first. Add a "## Round 1 follow-up" section with one line per round 1 finding ID: fixed, partly fixed or not fixed, with evidence. Then review everything fresh: new problems count fully, and score from scratch, giving no credit for effort or for improvement over round 1.
Context you should know (judge it, do not just accept it): G-2 videos need the owner's YouTube API key, which only the owner can supply; the curation pipeline exists, so judge how well the product teaches and behaves without videos (lessons and worked examples were added to all 249 topics) and say what is still missing. FRQ sections and AP-format stimulus items in mock exams (G-4) were not built this round; count that against feature completeness if you think it matters. The round "N" bubble at the bottom left of screenshots is the Next.js dev-mode indicator and does not exist in production. Screenshots use the mock tutor and mock grader (dev mode), so tutor reply text in them is canned; judge the real AI code paths in apps/web/src/lib/tutor and apps/web/src/lib/grading.


SCORING
Rate each dimension out of 10, harshly. 9 means "I would ship this to a paying customer and defend every detail"; 10 is near-perfect. Anything you would personally fix before shipping caps the score at 8. Dimensions:
1. Code quality (architecture, duplication, error handling, data access)
2. Code readability (naming, function size, formatting; long single-line JSX counts against it)
3. Type safety
4. Test quality and coverage (unit, route, e2e; flakiness risk)
5. Security and privacy
6. Performance (queries, N+1, payload sizes, client bundles)
7. Accessibility (semantics, labels, focus, keyboard, contrast, reduced motion)
8. UI visual quality (polish, consistency, alignment, spacing rhythm)
9. UI design (layout, hierarchy, typography, use of the design system)
10. UI navigation and information architecture (findability, wayfinding, dead ends)
11. Mobile and responsive behaviour
12. Copy and content quality (UI copy, flashcards, questions, feedback text)
13. Feature completeness against Khan, Fiveable, Quizlet, Albert and UWorld for this one-student use case
14. AI tutor and AI grading quality and safety (prompting, guardrails, failure modes, UX)
15. Docs and operability (README, docs/, scripts, CHANGELOG, decisions)
16. Overall product (would the owner actually use this daily and score 5s?)

OUTPUT
1. Write the full review to /tmp/ayc-review/round2.md with a shell heredoc (this is the only file you may write). Structure:
   - "## Scores" table: dimension, score, one-line justification.
   - "## Findings" grouped by these workstreams (so fixes can run in parallel without file conflicts): A. Data, API and server code; B. Shared UI components and design system; C. Page layouts, navigation and IA; D. Practice, exams and flashcards UX; E. Tutor and AI grading; F. Tests; G. Content (flashcards, questions, copy); H. Docs and ops. Each finding: ID (e.g. C-3), severity, evidence (file:line or screenshot), what is wrong, the exact fix expected and how to verify it.
   - "## What would raise each score below 9 to 9" (one short paragraph per dimension under 9).
2. Your final message (returned to the supervisor) must be short: the scores table, the count of findings by severity, and the 10 most important findings in one line each. Do not paste the full review into the final message.
