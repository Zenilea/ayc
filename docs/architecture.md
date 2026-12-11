# Architecture

AYC is a pnpm monorepo. `apps/web` is the Next.js 16 App Router application,
`apps/tutor-bridge` is an optional loopback OAuth and Responses API bridge, and
`packages/content` and `packages/db` provide the validated content and persistent
application data.

## System map

```text
Browser
  │ pages and JSON API requests
  ▼
Next.js web app (apps/web, 127.0.0.1:8790 production / :8795 development)
  ├─ proxy request gate: host allowlist, JSON writes, owner authorization
  ├─ @ayc/content: YAML and question JSON + validated, file-stamp cache
  ├─ @ayc/db: Drizzle + embedded PGlite, migrations and per-user state
  ├─ Claude Haiku 5.5 tutor and FRQ grader (default) ── Claude API (ANTHROPIC_API_KEY)
  ├─ Gemini tutor and FRQ grader (archived, selectable) ── Vertex AI (ADC)
  └─ ChatGPT tutor ── loopback tutor bridge (:8791 API, :8792 login) ── Responses API

Mac mini LaunchAgents: web (:8790), optional tutor bridge, nightly backup,
and nightly documentation sync; Tailscale Serve publishes web on HTTPS :8443.
```

The request gate is `apps/web/src/proxy.ts`. It rejects an unapproved Host,
rejects API writes without a JSON content type, and authorizes requests through
`isAuthorized`. The allowlist is loopback hostnames plus exactly the hostname in
`AYC_PUBLIC_URL`; there is no blanket `*.ts.net` allowance. Set `AYC_PUBLIC_URL` to
the Mini's public URL so its hostname matches the Tailscale request Host. If it is
missing or wrong, public requests receive HTTP 421 and the site is unavailable
through Tailscale. `/api/health` is available to the local proxy without owner
authentication. In `AUTH_MODE=tailscale`, the app trusts the Tailscale login header
only when it matches `AYC_OWNER_EMAIL`; the app and bridge bind to loopback.
Production configuration fails closed if auth is missing or invalid. Local `pnpm dev`
uses the development identity.

## Web app and content

Next.js pages use `@ayc/content` on the server to load course, unit, topic, question,
and flashcard content. Files live in `packages/content/courses` and
`packages/content/questions`. Zod schemas validate each record as it is loaded. The
content package caches parsed records in process memory using file modification time
and size, so edits are picked up when the file stamp changes. Video curation and
question flags are stored in the database and overlaid on repository content when
requested.

The app keeps answer keys, MCQ rationales, and FRQ rubrics on the server until the
student saves an attempt. `recordAnswer` in `apps/web/src/lib/attempts.ts` checks the
answer against the question bank, saves the attempt and progress, schedules review
when needed, and returns the permitted reveal.

## Study and progress features

- Topic lessons render explanations, worked examples, practice, official links,
  videos, and the shared tutor.
- Practice shuffles MCQ options and displays positional letters. Unit practice tests
  and challenge exams are untimed; full and half mock exams are timed. Each selects
  questions by exam weights, saves answers and flags, and produces a report.
- Flashcards combine due cards and new cards. New cards are capped at 20 per day.
- The review hub presents due question cards. Mistakes, progress, streaks, daily
  goals, and study planning are derived from saved attempts and review records.
- Search, video curation, and question reporting use the same content and database layers.

## Tutor and grading

The tutor loop, system prompt, tool definitions, thread history, and database writes
belong to `apps/web`. Claude Haiku 5.5 (`anthropic`, model `claude-haiku-5-5`, configured
with `ANTHROPIC_API_KEY` and optional `AYC_ANTHROPIC_MODEL`) is the default provider.
Gemini on Vertex AI (`gemini`, using server-side Application Default Credentials) is
archived but remains selectable. The `mock` provider is deterministic and used in
tests. Selecting `chatgpt` sends a request from the web app to
`apps/tutor-bridge` on loopback; the bridge holds the OAuth token and forwards the
Responses API stream, but has no course logic and does not open the database.
Configuration and provider behavior are documented in [Tutor](tutor.md).

FRQ grading defaults to Claude Haiku 5.5 (`anthropic`, independent via
`AYC_GRADER_PROVIDER`), checks the model response against the rubric, and saves one
grade per attempted answer. The tutor's `grade_frq` tool and practice use the same
grading function. Gemini on Vertex AI (`gemini`) is archived but remains selectable
for grading; the `mock` provider has a deterministic grading path for tests and is
rejected in production. The app permits up to 40 new AI grades per user in a rolling
24-hour period. The optional `AYC_GRADER_MODEL` overrides the active grader
provider's model when it names an allowlisted model (default `claude-haiku-5-5` or
`AYC_ANTHROPIC_MODEL`; `AYC_GEMINI_MODEL` when `AYC_GRADER_PROVIDER=gemini`).

## Database and backups

`packages/db` uses Drizzle's PostgreSQL schema and PGlite. The web process owns the
database; its files are stored in `$AYC_DATA_DIR/pg`, defaulting to
`~/.local/share/ayc/pg`. On startup, the database package applies all pending
migrations in `packages/db/migrations` in journal order. Tests set
`AYC_DATA_DIR=memory`.

The backup script asks the running web process to dump its database. The scheduled
backup LaunchAgent runs daily at 03:17 local time; backups default to
`~/ayc-backups`, retain the newest seven archives, and use restricted file and
directory permissions. Restore must run with the web agent stopped. See
[Operations](operations.md) for deploy, migration, backup, and restore steps.

## Processes and ports

| Port   | Process                                       | Use                                      |
| ------ | --------------------------------------------- | ---------------------------------------- |
| `8790` | Web production                                | Loopback only; reserved for `ai.ayc.web` |
| `8795` | Web development and primary Playwright server | Loopback only                            |
| `8796` | Playwright Tailscale-auth server              | Loopback only, started by the e2e config |
| `8791` | Tutor bridge API                              | Loopback only                            |
| `8792` | Tutor bridge OAuth callback                   | Loopback only; can be forwarded over SSH |
| `8443` | Tailscale Serve                               | HTTPS publication of `127.0.0.1:8790`    |

The `ai.ayc.web` LaunchAgent runs the production web server and restarts it if it
exits. `ai.ayc.tutor` keeps the optional bridge running. `ai.ayc.backup` makes the
scheduled backup. `ai.ayc.docsync` runs the daily documentation sync. Their templates
are in `launchd/`; install and maintenance steps are in [Operations](operations.md).
