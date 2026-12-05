# AYC (Ace Your Classes)

AYC is a study site for AP Physics 1, Biology, Calculus BC, and Psychology. It
includes topic lessons with worked examples, shuffled practice, unit practice tests,
timed mock exams and challenge exams, flashcards, a review queue, progress and study
planning, and a streamed AI tutor with rubric-based FRQ grading.

## Status and scope

AYC is a personal project, built for one student and run on a single machine
behind Tailscale. It is not a hosted service. Anyone can read the code and run it
locally with the quick start below. The production setup described in
[Operations](docs/operations.md) and [Security](docs/security.md) assumes a single
owner, and the app does not manage accounts.

The repository holds no credentials. Keys, the owner's email, and the tutor secret
live in an env file outside the checkout; [`scripts/ayc.env.example`](scripts/ayc.env.example)
lists the variables with blank values. The tutor and grader call Google Vertex AI
(Gemini) or the Anthropic API when you configure credentials. For offline work, set
`AYC_TUTOR_PROVIDER=mock` to use a deterministic mock instead.

The question bank is written to be original (see the
[question-bank brief](docs/question-bank-brief.md)); released College Board items
are linked, not reproduced. AP® is a trademark registered by the
College Board, which is not affiliated with, and does not endorse, this project.

## Repository layout

- `apps/web` — Next.js 16 App Router site and its API routes.
- `apps/tutor-bridge` — optional loopback OAuth and ChatGPT Responses API bridge.
- `packages/content` — validated course, unit, topic, question, and flashcard content.
- `packages/db` — Drizzle schema, migrations, and embedded PGlite database.
- `scripts` and `launchd` — local deployment, backup, and Mac mini operations.
- `docs` — architecture, authoring, design, security, tutor, and operations guides.

## Quick start

`package.json` pins pnpm `12.8.1`; `.nvmrc` records Node 26 for a standard local
shell. The managed shell used for this workspace requires the Node 22.23.2 path
below before running pnpm commands:

```sh
export PATH="$HOME/.local/node-v22.23.2/bin:$PATH"
pnpm install --frozen-lockfile
```

Start the development server at <http://127.0.0.1:8795>:

```sh
export PATH="$HOME/.local/node-v22.23.2/bin:$PATH"
pnpm dev
```

In a second terminal, run the unit and script test suites:

```sh
export PATH="$HOME/.local/node-v22.23.2/bin:$PATH"
pnpm test
```

Run the Playwright suite with its isolated dev server on `127.0.0.1:8795` and its
Tailscale-auth server on `127.0.0.1:8796`. The e2e configuration requires a
production build for the latter server, so build first:

```sh
export PATH="$HOME/.local/node-v22.23.2/bin:$PATH"
pnpm build
pnpm e2e
```

To validate course and question files:

```sh
export PATH="$HOME/.local/node-v22.23.2/bin:$PATH"
pnpm content:check
```

For production deployment and database operations, see
[Operations](docs/operations.md).

## Documentation

- [Architecture](docs/architecture.md)
- [Content authoring guide](docs/content-guide.md)
- [Design components](docs/design/components.md)
- [Design tokens and visual rules](docs/design/tokens.md)
- [Operations and deployment](docs/operations.md)
- [Security](docs/security.md)
- [Tutor and FRQ grading](docs/tutor.md)
- [Question-bank brief](docs/question-bank-brief.md)
- [Decisions](docs/decisions.md)
- Archived handoff records preserve earlier session context and may describe a
  previous repository state: [orchestrator](docs/handoff/2026-10-01-codex-orchestrator.md),
  [orchestrator prompt](docs/handoff/2026-10-01-codex-orchestrator-prompt.md),
  [video-curation prompt](docs/handoff/phase-3-video-curation-prompt.md), and
  [question-bank brief pointer](docs/handoff/question-bank-brief.md).
