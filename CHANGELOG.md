# Changelog

All notable changes to this project will be documented in this file.

This project follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- An `anthropic` tutor and FRQ grader provider calls Claude Haiku 5.5 through the Claude API (`AYC_TUTOR_PROVIDER=anthropic`, `AYC_GRADER_PROVIDER=anthropic`, `ANTHROPIC_API_KEY`). It is now the default; see Changed.
- `apps/web/scripts/blind-solve.ts` solves every MCQ blind on two Vertex models, and `frq-check.ts` checks every FRQ rubric against an independent strong answer. Both write resumable results and stop at a dollar budget.
- `scripts/footprint.sh` reports AYC's disk use for the main checkout, worker worktrees, the production checkout, run logs and the pnpm store, as shown size (what Finder and `du` count) and real size (the APFS private size, which counts clones such as `node_modules` at zero), plus free disk space. `--json` gives bytes for other scripts.
- `scripts/footprint-guard.sh` deletes `apps/web/.next` build output in worker worktrees that no process is using, previews what `wt-prune` would remove, and enforces the disk budget: it blocks (exit 2) above 8 GB real use or below 40 GB free, warns above 20 GB shown, and reports leftover worktrees (exit 3 with `--fail-on-leftovers`). `--dry-run` and `--report-only` delete nothing. A new `ai.ayc.footprint` LaunchAgent (`scripts/install.sh --footprint-only`) runs it report-only daily at 09:15 and posts a notification when AYC is over budget or a worktree is left over.
- `content:check` accepts `--root <dir>` so a worker worktree without `node_modules` can be validated by the main checkout's tools, loaded through `node --import` of the tsx loader rather than the tsx CLI, which needs a socket the Codex sandbox blocks.
- `scripts/round.sh` is how rounds create worker worktrees: `open` runs the footprint guard and refuses on leftovers or over budget; `worker` creates a content worktree (no `node_modules`) or a code worktree (installed offline from the pnpm store), runs the worker command with `AYC_CONTENT_CHECK` and `AYC_WORKER_OUT` in its environment, and on exit deletes the worktree's `.next` and saves the output under `docs/handoff/rounds/<round>/`; `close` prunes merged worktrees and reports anything kept. Logs go to the git-ignored `.runs/`.
- `ayc doctor` reports whether the `ai.ayc.footprint` LaunchAgent is loaded.
- `scripts/wt-prune.sh` safely removes worker worktrees whose `HEAD` is an ancestor of `main` (or `--base`). It keeps worktrees with uncommitted or untracked files, commits not in the base (including rebased or cherry-picked branches), locks, running processes, nested repositories, submodules, skip-worktree or assume-unchanged files, symlinked paths, unreadable directories, protected branches (`main`, the base branch, any branch checked out elsewhere) and any ignored file that is not build output (`node_modules`, `.next`, `.turbo`, `dist`, `coverage`, `playwright-report`, `test-results`, `*.tsbuildinfo`, `.DS_Store`, at the top level or inside `apps/*` and `packages/*`). It refuses to run inside `~/Projects/ayc-deploy`, with replace refs or grafts, or with an ambiguous base, ignores `status.showUntrackedFiles` and inherited `GIT_DIR`, rechecks everything just before removal, and supports a dry run and `--under`/`--branch-prefix` scoping.
- The tutor can run on Gemini through Vertex AI in the owner's Google Cloud project (the default until the Haiku switch, now archived), using the Mac Mini's Application Default Credentials. Only the allowlisted Gemini models are accepted. `AYC_TUTOR_PROVIDER=chatgpt` switches back to the ChatGPT bridge. The tutor panel names the engine it is using.
- Timed mock exams for each course, matching the May 2027 College Board formats set in each `course.yaml`. Biology has 60 multiple-choice questions in 90 minutes, then 6 free-response questions in 90 (2 long ones worth 9 points and 4 short ones worth 4). Physics 1 has 42 in 85 minutes, then 4 free-response questions in 95. Calculus BC Section I has Part A, 29 questions in 62 minutes without a calculator, and Part B, 13 in 38 minutes with one; Section II has Part A, 2 questions in 30 minutes with a calculator, and Part B, 4 in 60 without. Psychology has 75 in 90 minutes, then the Article Analysis and Evidence-Based questions, 7 points each, in 70. Every timed part has its own timer, and a part locks when its time ends or when you continue, so its answers can no longer change. A half-length mock takes half the questions and half the minutes of each part, rounded up. Questions are spread across units by exam weight and prefer ones you have not seen, and a mock includes whole stimulus sets so a table or passage is never split from its questions. Answers save as you go, a free-response draft saves shortly after you stop typing and is saved again before you continue or submit, and a reload resumes with the time left. When a part runs out of time you move on to the next one, and an exam that runs out of its last part is submitted on your next visit. Free-response answers are graded by AI after you submit, so the report can show "Grading Section II..." and refreshes itself. A response that could not be graded, or was never graded, offers "Retry grading"; a response that is already graded or still being graded cannot be graded again. If you have used your daily grading allowance, the unmarked responses are saved as failed with that reason and can be retried later. The report shows the multiple-choice score, accuracy by unit, and each free-response answer with its score by criterion. The estimated AP score weights the two sections as set for the course: half and half for Biology, Physics 1 and Calculus BC, and two thirds to one third for Psychology. It is labelled multiple-choice only until every response is graded. The exam history shows the score and estimate for each finished mock.
- Learning insights on My learning: totals, accuracy by course, unit and difficulty, activity over the last 14 days, and the topics to practise next.
- A study plan page that paces the topics you have not mastered in course order so each course is covered 14 days before its exam, then leaves 14 days for review. Each day holds about 90 minutes of study, filled round-robin so every course appears, and any overflow moves to the following days. Topics you started but have not mastered return for another look. Mock exams are fixed to the exam date: one 7 days before it, then one every 14 days earlier, for the dates still ahead, so they do not move when you reload or when you start late. A mock's time is its course's real exam time, for example 180 minutes for a full Biology mock. Each course also shows today's flashcard quota, the new and due cards to study. Every item and every day shows an estimated study time. Mastery on the plan, Home, My learning and the course pages is the same measure as the mastery rings.
- Search across courses, units and topics from the header, grouped as topics, lessons, flashcards, practice questions, units and courses. Each group shows its result count and the first few results, and "Show all N" opens the rest. Results link to the right page, are named by topic title without the topic number, and show one flashcard result and one lesson result per topic. The header box keeps your search text on the results page. Search follows the content cache, so it reloads edited content in development.
- AI grading for free-response answers. After you save an answer, "Grade my answer" scores it against the rubric criterion by criterion with feedback and a short summary of what to fix. Grades are saved and shown again on reload. AI use has a daily budget per person: 40 grades, shared by practice grading and mock exam Section II, and 200 tutor replies. The window is 24 hours from your first use and is reserved before the model is called, so parallel requests cannot go over it. Grading has its own provider setting, `AYC_GRADER_PROVIDER` (`gemini` or `mock`), separate from the tutor, and `mock` is refused in production. Every free-response criterion carries specific scoring notes, with acceptable and unacceptable example answers that the grader reads. A calibration check, `apps/web/scripts/grader-eval.ts`, compares the grader with 20 hand-scored responses and fails below 85% exact agreement per criterion.
- "Ask the tutor about this" on every answered question opens the tutor with the question ready to discuss.
- Flashcards for every topic, with spaced repetition: flip a card, mark it "Got it" or "Still learning", and it comes back when it is due. The prompt stays visible when you flip a card and the answer appears below it. Each course page shows how many cards are due. Space flips and 1 and 2 rate.
- A mistake notebook on My learning lists the multiple-choice questions you last got wrong so you can retry them in place.
- Unit tests (15 questions from one unit) and a course challenge (30 questions across the course, weighted like the exam). Both are untimed, resume where you left off, and report accuracy by topic or unit.
- Lessons on every topic page in all four courses: a short explanation that teaches the topic, then a worked example whose solution stays hidden until you open it.
- A Today dashboard on Home: where to continue, what is due, flashcards per course and mastery per course.
- A Review hub that gathers due review questions, due flashcards and the mistake notebook. The notebook groups mistakes by topic, can be filtered, and opens the newest group first. It shows one summary of what is ready instead of three count tiles, and Home labels the missed-question card "missed questions due".
- Practice sets can be repeated with the answer choices shuffled. "Practise again" starts the set over. Choices are always labelled A to D in the order shown, the shuffle is the same on every reload, and your saved attempts stay.
- Mock exams: flag questions for review (saved with the exam), spoken and visible warnings at five minutes and one minute, a confirmation before submitting each section, and a report that lists every question, the time taken and a link to practise the weakest topic. Until you have answered 3 questions in a topic, the report says how many more it needs to name a weakest topic. Each answer is saved in the order you gave it, so a slow request can never overwrite a newer choice.
- Flashcards keep new cards apart from due ones, introduce at most 20 new cards a day, and start with topics you have already practised.
- The tutor page has labelled course and topic pickers that show the full title of the chosen topic, and your saved conversations; the dock and the page share one chat. The tutor hint appears only when a practice question is waiting for your answer.
- Breadcrumbs from every course, unit, topic, mock exam and report page back to Courses, and branded error and not-found pages.
- Question stems and stimuli render markdown, including tables, bold text and math.
- Stimulus sets for exam-style questions. Each course has a `stimuli.json`, and each set is one experiment, data set or study summary that every question in it needs. Biology has 40 sets of 4 or 5 questions (31% of its multiple-choice questions), Physics 1 has 26 sets of 2 to 5 (25%), and Psychology has 30 sets of 3 to 5 (30%). Calculus BC has 60 single-question tables and function definitions. In a mock a set stays together, in order, and sets fill at most 40% of a Biology or Psychology part and 30% of a Physics 1 part. Every Calculus BC multiple-choice question is flagged for calculator use, and 60 require one, which fills Part B of Section I.
- Free-response questions are typed to fill the exam's slots, with 6 questions of every type: 36 for Biology, 24 for Physics 1, 24 for Calculus BC (16 no-calculator and 8 calculator-active) and 12 for Psychology. The banks support 6 distinct full mocks for Biology, 4 for Calculus BC, 6 for Physics 1 and 4 for Psychology.
- `scripts/measure-latency.mjs` measures the answer and mock submit routes against a running build. On the production build with an on-disk database, 50 sequential requests each measured a p95 of 4 ms for answers and 3 ms for mock submits.
- `apps/web/scripts/note-audit.ts` sends every free-response scoring note to the live grader and lists each row where an acceptable note loses its point or an unacceptable note earns one. See docs/operations.md.

### Changed

- The tutor and the FRQ grader default to Claude Haiku 5.5 (`claude-haiku-5-5`) through the Claude API when `AYC_TUTOR_PROVIDER` and `AYC_GRADER_PROVIDER` are unset (ADR-0007, PLAN-0003 W-002). Gemini on Vertex is archived: it stays selectable with `gemini`, and docs/tutor.md and docs/operations.md say how to re-enable it. In production a missing `ANTHROPIC_API_KEY` is a configuration error; tests, e2e and in-memory runs stay on the mock even when a key is exported. `ayc doctor` reports whether the key is set, never its value. The Vertex credit window's spend and outputs are archived in docs/handoff/rounds/2026-12-11-vertex-usage-archive.
- The Claude tutor keeps the thinking, redacted thinking and text blocks Claude streams before a tool call and replays them, unmodified and in order, in the next tool round, as the Messages API requires when thinking is on. Both Claude requests refuse redirects, so a redirect from a loopback `ANTHROPIC_BASE_URL` cannot resend the key and body to another origin.
- Unit tests and e2e force the mock tutor and grader and clear model keys and projects, so an exported `AYC_TUTOR_PROVIDER=anthropic` (as in `scripts/ayc.env.example`) or a key in the shell can no longer make them call a paid API. A vitest setup file also fails any request to anthropic.com, googleapis.com or openai.com.
- The archived Vertex scripts `blind-solve.ts` and `frq-check.ts` refuse to run without `--allow-vertex-spend`. `frq-check` counts the Vertex solve cost as soon as the solve returns, so a grading failure no longer hides spend from its budget guard, and failed spend is counted again on resume.
- `ayc doctor` warns (without failing) when `AYC_TUTOR_PROVIDER` or `AYC_GRADER_PROVIDER` is still `gemini` from an older environment file.
- The Claude FRQ grader no longer sends `temperature`. Claude Haiku 5.5 rejects it (HTTP 400 "`temperature` is deprecated for this model"), so every Haiku grade failed. With the fix, the 82-criterion grader eval on Haiku 5.5 scored 81 of 82 exactly (98.8%) and 82 of 82 within one point (PLAN-0003 W-003).
- `ANTHROPIC_BASE_URL` can point the Claude provider at a loopback stand-in for local end-to-end checks without a key. Any host other than `api.anthropic.com` or loopback is refused, so the key cannot be sent elsewhere.
- The header search box keeps text typed while a page is still loading. It sat in a Suspense boundary whose server-rendered fallback form React replaced with a new one when the boundary was revealed, which can be hundreds of milliseconds after the page hydrates. Text typed into the fallback was lost and the search went out as `/search?q=` (CI run 48908695030). The box now renders once, with no fallback.
- The Today dashboard e2e test no longer fails on a course's mock exam day, when the mock fills the day's plan and the day's topics move on (CI run 45541668916).
- The Gemini model allowlist is now `gemini-3.1-pro-preview` and `gemini-3.8-flash`. `gemini-2.5-pro` and `gemini-2.5-flash` return 404 on Vertex for the AYC project and were removed. The grader golden answers were rewritten to match the current question stems, and the live grader eval scored 82 of 82 exactly on 2026-11-19.
- `pnpm ayc <command>` replaces `pnpm exec ayc`, which pnpm 12 cannot resolve for the root package's own bin.
- The `<html>` element sets `data-scroll-behavior="smooth"` so Next 16 scrolls to the top instantly on client navigations again. With smooth scrolling left on, the sticky header overlapped the first breadcrumb link mid-scroll after a mock exam submit, and the accessibility e2e's target-size check failed intermittently (CI runs 37829984959 and 38089378966).
- Question bank, rounds 11 and 12: every changed item in all four courses was re-solved by an independent verifier until it reported no wrong key, computation error or other objective defect. Items flagged twice were rebuilt from a written design, for example a biology item whose old "follow-up" question had two defensible answers. Biology 1.1-q09 now asks about heat removed per gram of evaporating water, because the old rubric rejected the standard heat-of-vaporization answer. Answer positions are back to 25% per letter in every course, and `content:check` reports no violation in any course.
- Practice shows one question at a time with Previous and Next and a "Question 3 of 10" label. An "All questions" checkbox brings back the whole set on one page. You can choose an answer with 1 to 4 or A to D and press Enter, and a checkbox turns the shortcuts off. The options sit in a "Practice options" disclosure and the keyboard hints are hidden on touch screens. After you answer, the page explains your choice and the correct choice, and "Show all explanations" opens the other two.
- Unit exam weights in `course.yaml` are numeric ranges instead of text, and the Calculus BC weights were corrected to the course framework, for example unit 6 is now 17 to 20%.
- Progress bars use the success colour, and pages no longer scroll sideways on mobile. The mock exam timer stays visible on mobile.
- The course page and My learning show mastery, the same measure as the mastery rings, instead of the share of topics started and counts of topics mastered. Mastery is the mean of the topic rings for a course and, on My learning, across the courses you have started.
- The header has a Tutor link, and the search box sits on its own row on narrow screens. On a topic page the practice and flashcard buttons come right after what you will learn, the key ideas start collapsed, and the unit page shows the unit title in the breadcrumb.
- Every multiple-choice explanation starts with "Correct: " or "Not quite: " followed by a sentence that begins with a capital letter. The options in one question match in capitalisation and in whether they end with a full stop, except options written as math. A content check enforces both rules.
- `content:check` now also rejects a stimulus that breaks its contract (a set must hold 2 to 5 questions, and Calculus BC stimuli one), a missing or misplaced calculator flag, typed free-response questions whose rubric points do not add up to the type's total or that lack scoring notes, an answer key that is not one of the options, HTML in question text, and text that points to a figure the app cannot show. It reports how many distinct full mocks each bank supports and fails below 3.
- End-to-end tests wait for the server's responses instead of fixed timeouts, which makes CI less flaky.
- Biology wrong answer choices were rewritten as misconceptions students really hold, and Physics, Biology and Calculus BC options were made grammatically parallel. No answer key changed.
- The site accepts only its own Tailscale address, the host in `AYC_PUBLIC_URL`, besides localhost. Other `*.ts.net` names are refused.
- Submitting a mock exam saves the answers, progress, score and the pending Section II grades in one transaction, so a failed submit changes nothing and a retry completes it. Pages no longer write while rendering.
- AP score estimates use bands set per course in each `course.yaml`.
- When you answer a tutor practice question, the server checks your choice against the answer key before the tutor replies, records it once, and the tutor's feedback follows that result. Tutor answers do not count toward practice mastery.
- Tutor replies show paragraphs, lists, emphasis and math, and say when a reply was cut off, blocked or empty.
- Buttons, cards and spacing use the design tokens everywhere, and the visual check also rejects raw palette colours, wide letter spacing and en or em dashes in page copy.
- Biology and Psychology wrong answer choices were rewritten so the correct answer is no longer usually the longest one. No answer changed.
- Content pages and question banks are loaded once and kept for the life of the server in production, so edits need a restart or deploy. In development they reload when a file changes.

### Fixed

- Moved four Calculus BC questions to the topics they test, added limit law and comparison test practice, replaced a shell problem with washers, and clarified calculator requirements and notation. The content checker now catches unclosed numeric expressions after inline math.
- Retired questions no longer block the review queue, inflate review or mistake counts, or set the next review time. Previous answers and schedules are preserved.
- Moved eight Psychology questions to the topics they test, added practice on the misinformation effect and gratitude, and corrected the part (b)(i) label in the operant conditioning rubric.
- Free-response items say what they are. A typed exam FRQ shows "Exam FRQ: <College Board task type>, N points"; an untyped item shows "Short-answer practice, N points". The task-type names sit next to the FRQ type enum in `@ayc/content` as an exhaustive record, so a new type fails to compile until it has a name (R10-M5).
- A stimulus can carry an optional `note`, shown as a caption under it. Psychology's "Fictional study written for practice." moved there, so each study opens with the study itself (R10-m6).
- The mock exam review shows a shared stimulus in full under the first linked question; later questions in the set name that question and keep the stimulus behind a "Show it again" disclosure (R10-m5).
- A graded FRQ no longer leaves an empty bordered band when the rubric is hidden (R10-m1).
- The mock exam launcher has one request helper; FRQ answer status has one source of truth (`mockFrqAnswerStatus`); the wide-table e2e test starts from a dev-only first-question header instead of walking the live bank (R10-m2, m3, m4).
- Biology, Calculus BC and Physics 1 multiple-choice stems are complete questions and their options are complete, parallel choices: the round 10 review found 118 Biology, 50 Calculus, 13 Physics and 17 Psychology four-word questions ("What process?") and over 180 lowercase fragment option sets (R10-M1). Converting completion stems first put the answer into the stem; a second pass removed keys that restate the stem, absurd distractors ("every enzyme cuts every DNA molecule", "Founder effect necessarily.") and non-parallel option sets, and rewrote the 42 "describes a different process" rationales (R10-M2). Named items fixed include biology-2.8-q05, 2.9-q08, 3.2-q07, 5.3-q04, 6.6-q06, 7.10-q07; calculus-bc-1.7-q08, 4.2-q01, 5.12-q07, 6.3-q08, 8.10-q08, 10.9-q01, 10.12-q19/q20; physics-1-1.1-q02, 2.6-q03, 2.6-q06, 8.2-q06, 8.3-q11.
- Psychology asks complete questions and leans on application: 189 sentence-completion stems are now questions, and 73 of the 128 bare "Which term describes ...?" items are short scenarios about a person or study, as on the May 2027 exam. A key audit of every rewritten item corrected psychology-5.2-q05's key, removed a second correct option from 3.4-q08, and fixed rationales left describing an older version of the stem (2.2-q05, 2.3-q03). Each stimulus opens with the study; "Fictional study written for practice." is its caption (R10-M1, R10-m6).
- `content:check` enforces question form and checks rationale arithmetic. A multiple-choice stem must close with a complete question (a four-word question passes only if it contains math), and a prose option set may not open in lowercase. A four-word phrase may not recur across 8 or more distractor rationales unless it is the course's subject wording. Equalities in rationales are evaluated and must hold to the precision shown. Every control character except a line break is rejected, and a line break inside math is reported as a lost TeX command. The slot rule clusters task frames by similarity instead of matching hard-coded patterns, and shared MCQ, Jaccard and grouping helpers live in one module (R10-M1 to M4, R10-m2, m3).
- On phones, a wide data table in an exam question no longer widens the page: the table scrolls inside its box, and the fixed exam controls no longer cover the last answer.
- Starting the same exam twice at once, with a double tap or from two tabs, resumes the one open exam instead of failing with a server error, and the exam launcher shows a readable message when a start fails.
- Mock exam reports no longer print "Section I · Section I" or a second "No answer", and the multiple-choice review shows each option's text beside its letter.
- Tutor tables scroll inside a keyboard-focusable region on phones, and tutor headings never outrank the page heading.
- Physics 1 has 16 more typed free-response questions, so each exam type has 10 and the course supports 8 full mock exams instead of 6. Rebuilt stimulus sets hold the data their questions need, measured data carry realistic scatter instead of sitting exactly on the model, and the set answer key is balanced (A 27, B 21, C 21, D 27).
- Calculus BC rationales open with the option's own step or slip instead of a stock phrase. Every computed distractor in units 6 to 10 was recomputed against the slip its rationale names, unit 8 volume questions use the varied forms the exam uses, and unit 10 series questions use wrong answers specific to each item.
- Biology sets ask for a follow-up procedure in 4 sets instead of 7, set 1's trials vary like real measurements, set 14 is a factorial design with replicates, and two questions that cued or trivialized their answer are rewritten.
- Psychology applied questions are written for their own study instead of one shared template, and two acceptable scoring examples now earn their points.
- Math that was mis-delimited or missing its delimiters in six Calculus BC questions renders correctly, and a Physics 1 table that showed literal "\n" characters displays as a table.
- `content:check` rejects repeated option ideas, repeated stem templates, stock rationale openers, untrimmed strings, math commands that lost their backslash, and unbalanced or missing math delimiters (decision 70).
- Mock exam reports show each free-response row as its criterion and the points earned, instead of a run-on "pathway.: 0 of 1 points", and grading feedback no longer repeats the criterion under its own heading. Free-response answers no longer nest a block inside a paragraph, which caused a hydration error in development. The free-response grading e2e test fails on any console error, and the accessibility checks now cover the study plan, the unit-test launcher and a submitted mock report.
- Calculus BC math renders correctly: 26 items wrote function names such as ln and sin without a backslash inside math, which showed them as italic letters. `content:check` now rejects that. Calculus BC 8.12 q07 states its region, and each wrong value follows from its stated mistake; 1.16 q04 and the unit 4, polar and series rubrics are corrected.
- Physics 1 stimuli 15, 17 and 19-26 are each one experiment with one varied quantity and realistic lab values, and their linked questions need the data, including predictions for untested inputs. Physics 1 rubric rows are labelled with their part and say what earns the point.
- Biology sets no longer share a "why did it level off" question, their introductions no longer state the result the questions ask about, and the replacement questions assess different practices (percent change, error bars, controls, graph choice, experimental design). The Biology 7.1 q04 key is corrected, and Biology free-response stems no longer give away a part's answer.
- Psychology rubric criteria are complete sentences that say what earns the point, and its scoring notes are realistic student answers. Psychology 3.5 q01 and 2.1 q17 have one defensible key.
- `content:check` catches a question slot repeated across sets, a stimulus that mixes unrelated setups, and a rationale repeated between options of one question. Near-duplicate options and unacceptable notes close to the acceptable one are listed as advisory review candidates, because most are deliberate parallel distractors or reversed answers. Its tests describe rule behaviour with independent fixtures instead of copying round 7 wording.
- Unacceptable scoring examples now show only the wrong answer, as a student would write it. They never include the correction, a reason, or a correct answer. Examples no longer narrate ("I used ...") or start lowercase. Every rubric row is labelled with the part it scores, and every part has a row.
- Biology stimulus sets ask questions specific to each experiment instead of the same three questions. Psychology and Calculus BC explanations name the specific mistake behind each wrong choice, with the value checked. Physics 1 stimuli 1-3 are each one investigation. Wrong values in Physics 1 2.7 q01 and 8.4 q07 and Calculus BC 8.1 q05 and 8.5 q01 are corrected.
- `content:check` catches a reworded template as well as the original wording. It compares sentence skeletons with nouns and numbers removed, and it flags:
  - repeated rationale phrases and openings;
  - first-person or lowercase scoring notes;
  - unacceptable notes that contain the correction;
  - pasted table headers;
  - repeated criterion openings.
    Its regression fixtures are copied from real defects.
- The development grading stub's summary now matches the score it gives, and each row's feedback names its criterion.
- Scoring notes in all four courses are rewritten per rubric row. Acceptable examples show a student's own work, and unacceptable examples are real mistakes with the wrong value worked out, instead of the criterion reworded. These notes are what the grader compares answers with.
- Biology and Psychology stimulus sets no longer share option lists, explanation sentences or caption frames, and their explanations no longer repeat the study title, which also showed in mock reports. Biology 8.3 q10's rubric now matches its prompt.
- Calculus BC 5.6 q04 has one defensible answer, and the explanations for 7.5 q03 and 8.9 q04 now give the right values.
- The tutor no longer refunds a grade it has already saved. The study plan labels revisited topics and keeps new topics in unit order. On a phone, Home is shorter, course titles wrap cleanly, and focusing an answer choice in a mock scrolls the whole choice clear of the controls.
- A full mock no longer loses its next part: moving on from the last question of a part used to open the next part at a question number it does not have. A part that expired while you were away no longer restarts its timer when you return.
- Grading that fails in the tutor no longer uses up the daily grading budget, and a failed mock grade always ends as failed instead of staying pending.
- Mocks always include their course's minimum number of stimulus sets.
- Biology's stimulus sets are rewritten as distinct experiments with named variables, units, replicates and variability, and their questions ask different science practices. No explanation is reused across three questions. Biology 5.3 q17 now needs a chi-square test.
- Psychology's scoring notes describe each question's own study, 3.4 q12 has one answer, and stimulus-set questions and explanations are written for their study.
- Calculus BC calculator questions use realistic constants, need the calculator, cover every unit with no unit over 10, and every distractor is the value of a named mistake. Calculus BC 10.12 q12 (d) asks for an error bound.
- Physics 1 8.4 q12 is given to three significant figures, and its scoring notes are no longer shared between questions.
- Home labels the mistake notebook count apart from questions due, search snippets start and end on whole words, and the sticky mock controls no longer cover the last answer choice on a phone. Keyboard shortcut hints and their toggle are hidden on touch screens.

- Moving between timed mock parts is safe to retry. A submit names the part it ends, and a repeated or late submit, such as a timer firing twice or a network retry, no longer skips the next part or ends a Calculus BC exam early.
- AI grades and tutor replies that fail no longer count against the daily budget, and a mock's free-response section is graded only when the budget covers all of it.
- Mock answer choices are shuffled per exam, so the key is no longer usually in the same position. Calculus BC Part B now has 60 varied calculator questions, replacing 56 copies of one "evaluate this integral" item, 77% of which were keyed A.
- Scoring notes were rewritten by hand where they copied the criterion or reused one template sentence across questions (Physics 1, Biology and Calculus BC), and a Physics 1 note that accepted the wrong unit for a spring constant was corrected.
- Psychology article analysis questions now ask in part F whether a finding supports or refutes the hypothesis, as the College Board scores it.
- Content fixes: an ambiguous Physics 1 rotation question (6.1 q08), a wrong Calculus BC rationale (8.10 q06), a Calculus BC stem that gave away a later answer (7.8 q11), a Biology stimulus whose text contradicted its table, typed free-response questions that did not test their type, distractors no student would choose, rationales that relied on facts the stimulus never stated, and math written outside math markup.
- The unit-test and mock report reads correctly when nothing was answered, search counts are pluralised, result titles show the question, and free-response part labels sit inline with their text.
- An audit of every multiple-choice question fixed items with two defensible answers (Psychology 3.1 q05, Physics 1 3.1 q03, Calculus BC 2.8 q07, 5.7 q06 and 7.8 q04), undefined symbols (Calculus BC 6.5 q05), an incomplete rationale (Calculus BC 9.5 q04), near-duplicates (Physics 1 7.1 q04, Biology 6.1 q02) and implausible distractors. Other rewrites include Biology topics 2.9, 2.10, 3.4, 3.5, 4.6 and 6.6, Calculus BC topics 4.4 and 8.11, and the Physics 1 ramp stimulus, which now defines gravity. Calculus BC graph questions that pointed to a missing figure were reworded.
- Calculus BC questions that had two defensible answers, repeated options, or an unclear stem were corrected, including topics 1.15, 5.1, 5.2, 5.5, 5.6, 5.7, 5.8, 6.6, 7.4 and 10.5, and every Calculus BC explanation now follows the new format.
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
