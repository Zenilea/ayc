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

## Constraints when adding components

The banned-pattern list in [`tokens.md`](tokens.md#banned-visual-patterns) applies to
every new component. Two that come up most when adding UI here:

- No new icon dependency. `lucide-react` is deliberately absent; if a control
  needs a glyph, use text or an inline SVG drawn for that control.
- Motion is limited to the two existing uses, card hover lift and progress-ring
  fill. No scroll-triggered reveals, no cursor effects, no opacity fades on
  interactive elements.
- Copy names the actual state. `EmptyState` copy should say what is missing and
  what still works, not use placeholder phrasing.
