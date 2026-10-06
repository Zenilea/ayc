# Changelog

All notable changes to this project will be documented in this file.

This project follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- The tutor runs on Gemini through Vertex AI in the owner's Google Cloud project by default, using the Mac Mini's Application Default Credentials. Only the allowlisted Gemini models are accepted. `AYC_TUTOR_PROVIDER=chatgpt` switches back to the ChatGPT bridge. The tutor panel names the engine it is using.
- Timed mock exams for each course, matching the College Board multiple-choice section: Biology 60 questions in 90 minutes, Physics 1 40 in 80, Calculus BC 45 in 105, Psychology 75 in 90, or a half-length version. Questions are spread across units by exam weight and prefer ones you have not seen. Answers save as you go, a reload resumes with the time left, and an exam that runs out of time is scored on the next visit. The report shows the score, accuracy by unit and an estimated AP score from the multiple-choice section only.
- Learning insights on My learning: totals, accuracy by course, unit and difficulty, activity over the last 14 days, and the topics to practise next.
- A study plan page that paces the topics you have not mastered in course order so each course is covered 14 days before its exam.
- Search across courses, units and topics from the header.
- AI grading for free-response answers. After you save an answer, "Grade my answer" scores it against the rubric criterion by criterion with feedback and a short summary of what to fix. Grades are saved and shown again on reload. Up to 40 new grades a day.
- "Ask the tutor about this" on every answered question opens the tutor with the question ready to discuss.
- Flashcards for every topic, with spaced repetition: flip a card, mark it "Got it" or "Still learning", and it comes back when it is due. Each course page shows how many cards are due. Space flips and 1 and 2 rate.
- A mistake notebook on My learning lists the multiple-choice questions you last got wrong so you can retry them in place.
- Unit tests (15 questions from one unit) and a course challenge (30 questions across the course, weighted like the exam). Both are untimed, resume where you left off, and report accuracy by topic or unit.
- Lessons on every topic page in all four courses: a short explanation that teaches the topic, then a worked example whose solution stays hidden until you open it.
- A Today dashboard on Home: where to continue, what is due, flashcards per course and mastery per course.
- A Review hub that gathers due review questions, due flashcards and the mistake notebook. The notebook groups mistakes by topic, can be filtered, and opens the newest group first.
- Practice sets can be repeated with the answer choices shuffled. Choices are always labelled A to D in the order shown, and your saved attempts stay.
- Mock exams: flag questions for review (saved with the exam), spoken and visible warnings at five minutes and one minute, a confirmation before submitting, and a report that lists every question, the time taken and a link to practise the weakest topic.
- Flashcards keep new cards apart from due ones, introduce at most 20 new cards a day, and start with topics you have already practised.
- The tutor page has a course and topic picker and your saved conversations; the dock and the page share one chat.
- Breadcrumbs on course pages, and branded error and not-found pages.

### Changed

- The site accepts only its own Tailscale address, the host in `AYC_PUBLIC_URL`, besides localhost. Other `*.ts.net` names are refused.
- Submitting a mock exam saves the answers, progress and score in one transaction, so a failed submit changes nothing and a retry completes it. Pages no longer write while rendering.
- AP score estimates use bands set per course in each `course.yaml`.
- When you answer a tutor practice question, the server checks your choice against the answer key before the tutor replies, records it once, and the tutor's feedback follows that result. Tutor answers do not count toward practice mastery.
- Tutor replies show paragraphs, lists, emphasis and math, and say when a reply was cut off, blocked or empty.
- Buttons, cards and spacing use the design tokens everywhere, and the visual check also rejects raw palette colours, wide letter spacing and en or em dashes in page copy.
- Biology and Psychology wrong answer choices were rewritten so the correct answer is no longer usually the longest one. No answer changed.
- Content pages and question banks are cached in memory and reloaded when a file changes.

### Fixed

- 42 Calculus BC unit 9 questions showed broken math, and about 280 other math expressions used Unicode primes or text accents. All math now renders under KaTeX strict mode, and a content check and a test keep it that way.
- The tutor saves your message only after a successful reply, stops when you close the page, shows each tool once, and never sends internal tool arguments to the browser.
- The tutor's conversation list loads in a single query.

## [1.0.0] - 2026-10-05

The study site is ready for real use. A tutor that runs on the owner's own AI plan, a review queue for missed questions, mastery rings, a streak, a daily goal and an exam countdown join practice. A Phase 7 security review hardened the web app, the tutor bridge and the Mac Mini install.

0.2.0 was cut but never tagged or deployed; its changes ship in this release.

### Added

- The tutor. A token-holding bridge (`apps/tutor-bridge`) signs in with a ChatGPT plan through PKCE (login on 8792, API on 8791), and the tutor dock on topic pages runs the tool loop in five modes. Tutor threads, messages and misconceptions are stored per owner.
- The tutor bridge runs as its own LaunchAgent, `ai.ayc.tutor`.
- A review queue. Wrong answers become review cards on an FSRS-style schedule, and due cards are answered inline on `/review` through the same save path as practice.
- Mastery rings that mean mastery. A topic's ring is correct distinct multiple-choice questions over the topic's multiple-choice bank; a unit's ring is the mean of its topics.
- A streak that forgives a single missed day and a daily goal of 10 answers on `/me`, and an exam countdown on Home for the 2027 College Board dates: Biology 3 May, Physics 1 5 May, Calculus BC 10 May, Psychology 14 May.
- Nightly backups taken through the running app (`ai.ayc.backup`, `scripts/backup.sh`, `POST /api/backup`), `ayc restore`, and `scripts/install.sh --dry-run`.
- `docs/security.md`: the threat model, the controls, and the accepted risks.

### Changed

- Identity is read from each request's own headers everywhere, and auth fails closed. `dev` applies only when `AUTH_MODE` is `dev` or unset outside production; in a production build every other value, including `dev`, locks the app.
- The request gate moved to `apps/web/src/proxy.ts`, the Next.js 16 convention. The old `apps/web/middleware.ts` was only picked up by `next build`, so `next dev` and the dev e2e project never ran the gate.
- Answer keys, rationales and rubrics are no longer sent with the page. The server computes correctness from the bank and returns the reveal in the attempt response once the answer is saved.
- The tutor reveals a key only after an attempt exists; `check_answer` and `grade_frq` record the answer first. Question tools are scoped to the topic's course and capped at 4 calls per turn and 8 per request.
- Tutor requests use the OpenAI Responses API input shape.
- Backups are `0600` in a `0700` directory, the newest seven are kept, and `backup.sh` falls back to the CLI only when it cannot connect to the app.
- LaunchAgents get a fixed `PATH` (`/usr/bin:/bin:/usr/sbin:/sbin` plus the directories of `node` and `tailscale`) instead of a snapshot of the installer's `PATH`.
- A deploy (`scripts/setup.sh`) restarts the tutor bridge as well as the web app.
- Each e2e spec runs as its own user, and a second Playwright project tests the standalone build in Tailscale mode on port 8796.

### Fixed

- CI run 37216811478 was red because the e2e specs shared one database user. Each spec now has its own.
- Practice saves check the response and offer a retry instead of dropping an answer silently.
- `ayc restore --force` deleted the live database before checking the archive. It now restores into a staging directory, opens the staged database and queries it, and only then swaps it in, keeping the previous database as `pg.pre-restore-<timestamp>`.
- The review scheduler counts a lapse only from the review state.
- Tutor threads: a null id opens a new thread, and another user's or another topic's thread answers 404.
- Tutor bridge: an upstream timeout with a typed error event, one token refresh and retry on 401, and atomic `0600` token writes.

### Security

- Writes to `/api/*` must send `content-type: application/json` (otherwise 415) and are refused (403) on a cross-site `Sec-Fetch-Site`, a `null` `Origin`, or an `Origin` that does not match the request's own host and port.
- A Host allowlist against DNS rebinding: the web app accepts loopback names, `*.ts.net` and the `AYC_PUBLIC_URL` host, the bridge accepts loopback names only, and anything else gets 421.
- Every response carries `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: same-origin`.
- `POST /api/backup` runs one backup at a time (409) and refuses within 10 minutes of the newest backup (429), so repeated requests cannot prune the retained history. Its response no longer includes the backup directory.
- KaTeX output is capped (`maxSize` 10, `maxExpand` 100).
- Curation decisions are validated at runtime.
- Tutor bridge: the loopback peer is checked before routing; the API and login listeners are separate; the shared secret and OAuth state are compared in constant time; secrets shorter than 32 characters are refused; a web page cannot start a sign-in, and a forged callback cannot cancel one in progress.
- `scripts/install.sh` refuses to repoint installed agents at a different checkout without `--relocate`, generates a 64-character tutor secret when it is missing or short, and removes group and other permissions under the data directory.
- CI runs with `permissions: contents: read` and pins every action by commit SHA.

### Removed

- `GET` and `POST /api/review`, unreachable once due cards are answered inline.

## [0.2.0] - 2026-10-02

Practice reaches the student. The question banks built in the previous release were
validated and on GitHub but no page could render them; every practice page showed a
placeholder. This release makes 2,490 questions usable, records what a student
answers, and reports progress back.

It also fixes a CI workflow that had never once succeeded.

### Added

- Phase 4 practice UI: every topic page renders its question bank as eight multiple-choice items with per-option rationales, plus two free-response items with the rubric revealed on demand or saved to check later.
- Recorded practice attempts with instant marking, "check later" for free response, and a topic progress status that advances to mastered at four correct answers and never moves backwards.
- Answers are restored on reload, so a refresh no longer shows a solved set as unanswered.
- "Report a problem" on every question, filing into the existing content flags queue alongside video reports, with triage on the curate page showing the stem, options and keyed answer beside the report.
- Practice progress on the topic page: "3 of 10 answered, 2 right so far", replacing a static pitch.
- `/me` shows real totals and a per-course breakdown instead of promising a future update.
- Verified question banks for all four courses: 2,490 questions across 249 topics (600 biology, 1,110 calculus, 430 physics, 350 psychology).
- Question bank loaders in `@ayc/content` (`getQuestions`, `getQuestionCounts`, `getAllQuestions`).
- Phase 3 video curation queue, owner review UI, flags and approved-video overlay.
- YouTube discovery and idempotent content promotion scripts, with an allowlisted channel configuration.

### Fixed

- CI has failed on every run since it was added: `setup-node` with `cache: pnpm` shells out to pnpm before it is installed. pnpm is now installed before the Node setup step, and the first fully green run has been observed.
- Unit tests could open the real database, because each test file set the data directory itself and a file that forgot fell through to the default directory. That default is the same one the running production app uses, since the installed LaunchAgent does not override it, so a failing run wrote test attempt rows into the live database. The data directory is now set in vitest config for both packages and an `afterAll` guard fails the run if the suite is pointed anywhere but memory.
- The course page hardcoded "0% explored" and "Start anywhere" regardless of what had been answered. Both are now derived from recorded attempts.
- The home page promised to remember where you left off while offering no way to. It now shows the most recently practised topic with a link back to it.
- Answers were written to the database but never read back, so reloading a practice page showed a solved set as unanswered.
- The banned-visual-pattern gate now runs in CI rather than only on the owner's machine.
- A single millisecond tie between two recorded attempts could report either one as the latest; ties are now documented as harmless and the tests no longer depend on the winner.

## [0.1.0] - 2026-10-01

### Added

- Phase 2: full unit and topic structure for AP Physics 1, AP Biology, AP Calculus BC and AP Psychology (249 topics, exam weights, paraphrased objectives, key ideas) from the official Course and Exam Descriptions.

### Added

- Phase 1 learning UI: shared tokenized design system, responsive shell, course and unit paths, topic and practice views, and friendly placeholders across all 31 units.
- Added the AP Psychology 1.1 sample topic, KaTeX key-idea rendering, cached YouTube metadata support, progress stubs, and accessibility/navigation coverage.

## [0.0.1] - 2026-10-01

### Added

- Phase 0 workspace, route skeleton, course catalog, content validation, embedded database, CI, and architecture documentation.

### Operations

- Add Mac Mini install, deploy, health-check, backup, and nightly documentation-sync tooling with LaunchAgents.
- Run the web app from its standalone Next.js output with static assets copied into the traced app directory.
- Set the initial workspace and web app version to 0.0.1.
