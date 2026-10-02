# Decisions

1. 2026-10-01 Stack: Next.js App Router + TypeScript + Tailwind v4 + shadcn/ui, pnpm workspace (apps/web, apps/tutor-bridge, packages/content, packages/db).
2. 2026-10-01 Content as files, review state in DB: course/unit/topic YAML and question JSON in the repo; curation and flags in the database, overlaid at request time; content:promote writes approvals back as commits.
3. 2026-10-01 Postgres dialect from day one: Drizzle pg-core on embedded PGlite now, hosted Postgres later; only the web process opens the database.
4. 2026-10-01 Auth: web binds 127.0.0.1; Tailscale identity headers trusted only from loopback; owner allowlist. Scale-out sign-in will be Auth.js, not Sign in with ChatGPT.
5. 2026-10-01 Tutor bridge: Sign in with ChatGPT plan usage through a thin token-holding bridge on the Mini (login 8792, API 8791). The web app owns prompts, tools and the loop; the bridge never touches the database.
6. 2026-10-01 Tutor is owner-only in v1. One bridge holds one ChatGPT plan; a multi-user tutor is a separate provider workstream.
7. 2026-10-01 No Studocu. Terms forbid scraping and the content is mostly copyrighted uploads.
8. 2026-10-01 Learning objectives paraphrased, linked to the CED; AP® trademark disclaimer in the footer; videos embed-only with link-out, YouTube IDs stored, titles via oEmbed.
9. 2026-10-01 Own documents importer: the user drops PDFs, notes and question sets into Courses/AP <course>/ in their Obsidian vault; imported material is owner-scoped and never committed.
10. 2026-10-01 Ports: web 8790, tutor bridge 8791, bridge login 8792, published via tailscale serve --https=8443 (443 belongs to another app).
11. 2026-10-01 Video candidates are stored as IDs only; titles come from oEmbed at render; approvals live in the database and are promoted to files by `content:promote`.
12. 2026-10-01 Dev and e2e run on port 8795; 8790 is reserved for the LaunchAgent; Playwright never reuses an existing server.
13. 2026-10-02 Visual anti-patterns are banned by owner instruction. These are not defaults to weigh; they are not to be added: purple-to-blue gradients, gradient hero text, emojis in headings, one display font sprayed everywhere, colored left-bordered cards, glass-morphism cards, low-contrast dark mode, three-icon-boxes-in-a-row, a badge above the headline, Lucide icons everywhere, untouched snake components, scroll-triggered fade-in sections, a cursor-following line, buttons that fade on hover, inconsistent spacing, en dashes everywhere, generic buzzwords, serifed headlines or accent words, spaced-out text, unintentional serif, and grain texture. Recorded in `docs/design/tokens.md` as a checklist with the reasoning, so it applies to future work rather than only this pass.
