# AYC (Ace Your Classes)

AYC is a friendly, Khan Academy-style study site for four AP courses: Physics 1, Biology, Calculus BC, and Psychology. Phase 0 establishes the workspace, route skeleton, content schema and loader, embedded database, and CI; course topics and questions will arrive later.

## Repository layout

- `apps/web` — Next.js App Router study site on port 8790.
- `apps/tutor-bridge` — placeholder for the future Sign in with ChatGPT token bridge.
- `packages/content` — Zod schemas, YAML loader, and course/unit catalogs.
- `packages/db` — Drizzle Postgres schema backed by PGlite.
- `docs` — architecture, content authoring, decisions, and operations notes.

## Run locally

Use Node 26 and pnpm 12.8.1. Then run:

```sh
pnpm install
pnpm dev
```

The web app binds to `127.0.0.1:8790`. Run `pnpm content:check` to validate the course files. See [Architecture](docs/architecture.md), [Content guide](docs/content-guide.md), [Decisions](docs/decisions.md), and [Operations](docs/operations.md).
