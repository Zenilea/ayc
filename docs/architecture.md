# Architecture

## Workspace

The pnpm workspace contains `apps/web` (the Next.js study site), `apps/tutor-bridge` (a future token bridge), `packages/content` (validated course files), and `packages/db` (Drizzle with PGlite).

## Request flow

The Next.js App Router pages load course and unit data from `@ayc/content` on the server. Topic pages resolve a topic by its course, unit, and id. `/api/health` opens the database and reports application and database status. Only the web process opens the database.

## Authentication modes

`AUTH_MODE=dev` is the local default and uses `dev@local`. `AUTH_MODE=tailscale` permits requests only when the loopback-proxied `Tailscale-User-Login` header matches `AYC_OWNER_EMAIL`. Health remains available to the proxy. In tailscale mode, the web server must bind to `127.0.0.1`.

## Content and review state

Course, unit, and topic YAML plus question JSON live in the repository and are checked by `content:check`. Curation and flags live in the database and are overlaid at request time. `content:promote` will write approvals back as commits.

## Database

The app uses Drizzle's Postgres dialect with embedded PGlite. Data lives below `AYC_DATA_DIR/pg`; the default data directory is `~/.local/share/ayc`. Tests can use `AYC_DATA_DIR=memory`. Hosted Postgres can replace PGlite later while retaining the Postgres schema and dialect.
