# Design components

- `AppShell({ courses, children })` — shared AYC header, course menu, main landmark, and unchanged AP® disclaimer footer.
- `CourseCard({ course })` — course accent band, unit count, and 0% `ProgressRing` link card.
- `UnitPath({ course })` — numbered vertical unit path with connector, progress rings, and optional exam-weight badges.
- `TopicList({ topics, course, unit })` — accessible links for the topics in one unit.
- `TopicHeader({ course, courseTitle, unit, unitTitle, topic })` — current-page breadcrumb for a topic route.
- `VideoTabs({ videos })` — accessible video tabs with privacy-enhanced YouTube embeds and external watch links.
- `PracticeShell({ topic })` — official practice links and a question-set `EmptyState`.
- `TutorDock()` — fixed tutor pill and native dialog sheet with the Phase 5 placeholder.
- `EmptyState({ title, children })` — friendly illustration slot and short explanatory copy.
- `ProgressRing({ value, label })` — accessible SVG progress ring with reduced-motion-aware fill.
- `Math({ children })` — renders inline `$...$` expressions with KaTeX while keeping other text as React text.
