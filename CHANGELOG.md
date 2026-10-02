# Changelog

All notable changes to this project will be documented in this file.

This project follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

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
