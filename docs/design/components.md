# Design components

Shared web components live in `apps/web/src/components`. Page files compose these
components; data loading and authorization stay in server routes and libraries. This
catalog covers every component exported by that directory, including the small
primitives in `ui/`.

## App shell and navigation

- `AppShell({ courses, children })` provides the site header, course menu, search,
  skip link, main landmark, and AP® disclaimer footer.
- `Breadcrumbs({ items })` renders accessible breadcrumb navigation. Each item has a
  `label` and may have an `href`; the current page is plain text.
- `TopicHeader({ course, courseTitle, unit, topic })` presents the topic
  title and its course and unit context.

## Courses and lessons

- `CourseCard({ course, mastery? })` links to a course and summarizes its unit count
  and mastery percentage.
- `UnitPath({ course, progress })` presents numbered units, topic progress, and
  exam-weight information where available.
- `TopicList({ topics, course, unit })` links the topics in a unit.
- `LessonText({ text })` renders authored lesson text and inline math.
- `Math({ children })` renders `$...$` expressions with KaTeX and leaves surrounding
  text as React text.
- `VideoTabs({ videos })` provides accessible video tabs, privacy-enhanced YouTube
  embeds, and external watch links.
- `ExamCountdown({ courses, now })` shows the countdown derived from course exam
  metadata.
- `PracticeShell({ topic, course, questions, resumed })` provides official practice
  links, saved answer reveals, and the question-set empty state.
- `PracticeCta({ course, unit, topicId, total, summary? })` links a lesson to its
  topic practice set and shows saved-answer progress when available.

## Practice, exams, and review

- `PracticeSet({ course, topicId, questions, ... })` presents shuffled MCQ choices
  and FRQ response fields, saves attempts, and displays answer reveals only after
  save succeeds. It also exposes `McqItem`, `RetrySave`, and
  `shuffleOptions(options, random?)` for the practice flow.
- `PracticeTestLauncher({ course, kind, unit?, title, count })` starts an untimed
  unit test or course challenge exam.
- `MockExamLauncher({ course, title, counts, minutes, sourceUrl })` starts a full- or
  half-length timed course mock exam.
- `MockExamTaker({ course, exam })` presents an exam session, tracks answers and
  flags, and submits for a report.
- `FlashcardStudy({ cards, ... })` runs a flashcard session and records ratings.
- `ReviewCard({ card, question, ... })` presents a due question card and its answer
  reveal after the learner responds.
- `ProgressRing({ value, label })` displays accessible circular progress with a
  reduced-motion-aware fill.
- `DailyGoal({ summary })` shows today's saved study activity against the daily
  target.
- `StreakCard({ summary, hasHistory })` summarizes study streak history.

## Tutor and empty states

- `TutorDock({ course, topicId, topicTitle, ... })` opens the shared tutor chat in a
  native dialog from topic pages.
- `TutorChat({ course, topicId, topicTitle, ... })` provides provider-aware streamed
  chat, five tutor modes, saved thread history, and tool-use status. It is shared by
  the dock and `/tutor` page.
- `TutorMarkdown({ text })` renders the tutor's supported Markdown and math safely.
- `EmptyState({ title, children })` shows a friendly explanation when a page has no
  data or action yet.

## UI primitives

- `Button({ variant, size, href?, ...props })` renders a primary, secondary, quiet,
  or danger design-token button or link-button with shared sizing and focus treatment.
- `Badge({ ...props })` renders a compact status or category label.
- `Card({ ...props })`, `CardHeader({ ...props })`, `CardTitle({ ...props })`, and
  `CardDescription({ ...props })` provide bordered paper card structure.
- `Progress({ value, ...props })` renders the shared accessible progress bar.

## Constraints when adding components

The banned-pattern list in [`tokens.md`](tokens.md#banned-visual-patterns) applies to
every new component. Reuse the existing type scale, spacing, course colors, and
surface tokens. Do not add an icon dependency; use text or an inline SVG when a
control needs a glyph. Motion remains limited to card hover lift and progress-ring
fill. Copy should name the real state and say what the student can do next.
