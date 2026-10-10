**Run 1**

- stderr line mentioning `physics-1`: `physics-1 (packages/content/courses/physics-1): YAMLParseError: Nested mappings are not allowed in compact mappings at line 49, column 3:`
- Final stdout line: `3 courses, 23 units, 206 topics, 2378 questions`
- Exit code: `1`

This run validated the worktree content tree at `/Users/adhitya/Projects/ayc-wt/2026-10-10-w004probe/packages/content`, as indicated by the reported `packages/content/courses/physics-1` path.

**Run 2**

- Final stdout line: `4 courses, 31 units, 249 topics, 2872 questions`
- Exit code: `0`

This run validated `/Users/adhitya/Projects/ayc/packages/content`, as indicated by the successful Physics 1 results.