# Mac Mini operations

## Repository location

Every script in `scripts/` and `bin/` resolves the repository root from its own
path (`BASH_SOURCE` in shell, `import.meta.url` in Node), so the checkout can live
anywhere. Nothing in `apps/`, `packages/`, `scripts/`, `bin/`, `launchd/` or
`.github/` hardcodes a directory, and CI does not depend on the checkout path.

The dev checkout is `/Users/adhitya/Projects/ayc`. It may move; if it does, no code
change is needed for builds, tests or CI. Two things do need attention, both
outside the repo:

- The **installed LaunchAgents** bake in an absolute path at install time. After
  moving either checkout, reinstall them so the AYC agents point at the new location:
  `bash scripts/install.sh`. Until
  that is done the agents keep running the old path and will fail once it is gone.
- **Git worktrees** record the main repository's absolute path in
  `<worktree>/.git`. A worktree created before the move will not resolve afterwards.
  Recreate worktrees after moving rather than trying to repair them.

AYC runs as a per-user macOS LaunchAgent on the Mini. The production web server listens only on `127.0.0.1:8790`; development and Playwright use `127.0.0.1:8795`. Tailscale Serve publishes production on HTTPS port `8443`. The existing app using ports `80` and `443` is not managed by AYC.

## Worker worktrees

Use `scripts/round.sh` for every worker worktree. A round name looks like
`2026-10-10-r18`; worker names use lowercase letters, digits and hyphens.

```sh
bash scripts/round.sh open 2026-10-10-r18
bash scripts/round.sh worker <round> <name> --content -- sh -c 'codex exec -s workspace-write --skip-git-repo-check --add-dir "$(dirname "$AYC_WORKER_OUT")" -o "$AYC_WORKER_OUT" - < "$1"' sh docs/handoff/rounds/<round>/<name>-prompt.md
bash scripts/round.sh worker 2026-10-10-r18 app-fix --code -- codex exec -s workspace-write "Make the app change; do not build or run e2e."
bash scripts/round.sh status 2026-10-10-r18
bash scripts/round.sh close 2026-10-10-r18
bash scripts/round.sh close 2026-10-10-r18 --base main
```

Give each parallel worker a separate `worker` command and run those commands
in the background, then wait for all of them before integrating.

Open runs the footprint guard, which removes only unused `apps/web/.next`
output and blocks rounds over budget or with leftover worktrees. Each worker
gets a checkout under `${AYC_WT_DIR:-$HOME/Projects/ayc-wt}`. Open exits 2
when over budget or 3 when worktrees remain; both refusals create no round
files. Content workers have no `node_modules`. They validate by running
`sh -c "$AYC_CONTENT_CHECK"`; the command loads the main checkout's `tsx`
loader by absolute path through `node --import` and passes the worker content
directory with `--root`. Do not use the `tsx` CLI, which needs a socket blocked
by the sandbox, or run `pnpm` in a content worker. Code workers get
`node_modules` installed offline by `round.sh` before their command runs.

Workers never run `next build`, `next dev` or e2e. Only the round's integration
worktree and CI build or run e2e. The integration worktree is the main checkout
itself. Merge each completed worker branch into `main` there with a
no-fast-forward merge, for example:

```sh
git merge --no-ff 2026-10-10-r18/content-review
```

Run the checks needed for integration in the main checkout, then wait for CI.
Push only with the owner's approval. A worker worktree is merged only when
its recorded HEAD is an ancestor of the selected base commit. Rebases,
cherry-picks (even identical patches), and branches with unintegrated merge
commits are kept and must be removed by hand with `git worktree remove <path>`
followed by `git branch -D <branch>`.

Close first removes unused `.next` from safe round worktrees. It then prunes
only this round's clean worktrees under `AYC_WT_DIR` whose recorded HEAD is an
ancestor of the selected base, deleting their ignored build output. The ignored
build allowlist is `node_modules`, `.next`, `.turbo`, `dist`, `coverage`,
`playwright-report`, and `test-results` when the name is exactly the first path
segment or basename, plus basenames ending in `.tsbuildinfo` or exactly
`.DS_Store`. Workspace package output also counts when the first path segment
is `apps` or `packages` and the third path segment is exactly one of those
build names. For example, `apps/web/node_modules/.bin/next`,
`packages/db/dist/index.js`, and `apps/web/.next/cache/x` are build output;
`apps/web/src/dist.txt` and `packages/db/imports/dist/x` are not. Paths outside
`apps/` and `packages/` use only the first-segment or basename rule, so
`imports/dist/report.csv` is not build output. Any untracked path that is not
ignored keeps the worktree. Every other ignored path keeps the worktree and
names the first one in its reason. Worktrees with skip-worktree or assume-unchanged
files, sparse checkout, or submodules are always kept.
Any case-insensitive `.git` entry at least two levels below a worktree root
keeps it as `nested repository: <path>`, including repositories under
`node_modules` and tracked source directories. Worktrees on `main`, `master`,
the selected base branch, or a branch checked out in another worktree are kept
as `protected branch <name>`. An unborn or dangling HEAD is kept with the
reason `no commit at HEAD`. The tools refuse to run when grafts or replace refs
exist because they can change ancestry results.
Protected branch comparisons ignore letter case. A base name that resolves to
two or more of a local branch, tag, or remote-tracking branch is refused as an
`ambiguous base`. A worktree path, or one of its ancestors up to the worktree
root, that is a symlink is kept as `symlinked path`. If a filesystem scan fails
or reports an error, the worktree is kept as `unreadable directory`.

For a round worktree whose directory is already gone, close removes only its
Git worktree registration and leaves its branch. It never changes other
worktrees' registrations. `wt-prune.sh` refuses to run from inside the deploy
checkout. Close reports each remaining worktree and reason, then records a
footprint report. Exit 4 means one or more round worktrees remain. If none
remain, exit 2 means the guard blocks on budget; exit 0 means close completed
within budget. Inspect a kept reason and resolve or clean that branch before
retrying close. Use `close --base <ref>` to select another integration base.
There is a small window between the final recheck and `git worktree remove` in
which another process could change a worktree. A SIGKILL of `round.sh` skips
worker cleanup; close catches the leftover `.next` when no process is using
that worktree.

Worker logs, status, and process-group files are in the git-ignored
`.runs/<round>/`; worker outputs belong in `docs/handoff/rounds/<round>/`.
`.runs/<round>/round.json` records the opening measurement as the before-round
baseline, and `close.json` records the after-round measurement for comparison.
Check the footprint guard before opening a round and use its daily report-only
LaunchAgent report to track usage. Keep anything a later session needs in the
repository. `/tmp` and `~/Projects/ayc-wt` are not for material a later
session needs.

## Install

From the repository checkout on the Mini, run:

```sh
bash scripts/install.sh
```

The installer creates `~/.config/ayc/ayc.env` only if it does not exist, under
`umask 077`, sets the config directory and data/log directories to mode `0700`,
the env file to `0600`, and removes group and other permissions recursively under
the data directory. If `AYC_TUTOR_SECRET` is absent or shorter than 32 characters,
it generates a 64-character random hex secret in the env file without printing it.
LaunchAgents use `/usr/bin:/bin:/usr/sbin:/sbin` followed by the directory
containing the `node` executable resolved during installation and, when found,
the directory containing the Tailscale CLI. These extra directories let the web,
bridge and Node CLI find Node, and let `ayc doctor` find a Tailscale CLI for nightly
doc sync; other agent commands are available from system paths or use absolute paths.
The installer renders and bootstraps the five LaunchAgents. It kickstarts web, tutor,
and doc sync after installation; it does not kickstart the scheduled backup or
footprint agents.
Use `--dry-run` to print planned paths and `launchctl` commands without writing
files or calling `launchctl`. If installed agents point to a different checkout,
installation stops; pass `--relocate` when intentionally moving the agents. Use
`--web-only`, `--tutor-only`, `--docsync-only`, `--backup-only`, or
`--footprint-only` to install one agent. `--uninstall` boots out and removes the
five LaunchAgents while retaining config and application data.

## Environment

`~/.config/ayc/ayc.env` is sourced by the web, tutor, backup, and doc-sync scripts. A `pnpm curate:videos` command run directly in a shell does not source this file automatically; load it into the current shell before discovery. This exports the values without printing them:

```sh
set -a
. "$HOME/.config/ayc/ayc.env"
set +a
pnpm curate:videos -- --course psychology
```

The file is created with mode `0600`; keep it private and do not enable shell tracing while sourcing it.

| Key                              | Purpose                                                                                   | Default                                                                                                  |
| -------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `AUTH_MODE`                      | Authentication mode; Tailscale mode trusts the proxy login header                         | `tailscale`                                                                                              |
| `AYC_OWNER_EMAIL`                | Owner email allowed by the Tailscale auth middleware                                      | Empty; set before use                                                                                    |
| `AYC_DATA_DIR`                   | PGlite database directory (database files live under `pg/`)                               | `~/.local/share/ayc`                                                                                     |
| `AYC_BACKUP_DIR`                 | Scheduled backup directory                                                                | `~/ayc-backups`                                                                                          |
| `YOUTUBE_API_KEY`                | YouTube Data API v3 key exported from this env file for `pnpm curate:videos`              | Empty; discovery exits with code 2 until set                                                             |
| `PORT`                           | Local web listener port for the production LaunchAgent                                    | `8790`                                                                                                   |
| `AYC_VAULT_DIR`                  | Optional Obsidian vault root for nightly docs sync                                        | Empty; sync is skipped                                                                                   |
| `AYC_PUBLIC_URL`                 | Public smoke-check URL and the sole non-loopback hostname allowed by the web request gate | `https://<magicdns>:8443` placeholder; replace with the Mini's exact public URL                          |
| `AYC_TUTOR_PROVIDER`             | Tutor engine                                                                              | `anthropic` (`mock` in tests/e2e); set `chatgpt` for the local bridge or `gemini` for archived Vertex AI |
| `AYC_TUTOR_SECRET`               | Shared secret between web app and tutor bridge                                            | Generated by install if unset or shorter than 32 characters                                              |
| `AYC_TUTOR_CLIENT_ID`            | ChatGPT OAuth client id for the bridge                                                    | Empty until configured; only needed for the ChatGPT provider                                             |
| `AYC_BRIDGE_URL`                 | URL the web app uses for the bridge                                                       | `http://127.0.0.1:8791`                                                                                  |
| `AYC_BRIDGE_API_PORT`            | Tutor bridge API listener                                                                 | `8791`                                                                                                   |
| `AYC_BRIDGE_LOGIN_PORT`          | Tutor bridge OAuth callback listener                                                      | `8792`                                                                                                   |
| `AYC_TUTOR_TOKEN_PATH`           | Bridge OAuth token file                                                                   | `~/.config/ayc/tutor.json`                                                                               |
| `AYC_GCP_PROJECT`                | Vertex AI project (archived)                                                              | ADC `quota_project_id`; set explicitly when absent                                                       |
| `AYC_GCP_LOCATION`               | Vertex AI location (archived)                                                             | `global`                                                                                                 |
| `AYC_GEMINI_MODEL`               | Gemini model (archived)                                                                   | `gemini-3.8-flash`; limited to the documented allowlist in `docs/tutor.md`                               |
| `AYC_GRADER_PROVIDER`            | Independent FRQ grader provider                                                           | `anthropic` (`mock` in tests/e2e, rejected in production); `gemini` is archived                          |
| `AYC_GRADER_MODEL`               | Optional FRQ grader model override                                                        | Unset; follows `AYC_ANTHROPIC_MODEL` (`claude-haiku-5-5`), or `AYC_GEMINI_MODEL` when `gemini`           |
| `ANTHROPIC_API_KEY`              | Claude API key for the default `anthropic` tutor and grader provider                      | Unset; required in production, never commit it                                                           |
| `AYC_ANTHROPIC_MODEL`            | Claude model                                                                              | `claude-haiku-5-5`, the only allowlisted model                                                           |
| `GOOGLE_APPLICATION_CREDENTIALS` | ADC file path for archived Vertex AI                                                      | `~/.config/gcloud/application_default_credentials.json`                                                  |
| `AYC_TUTOR_UPSTREAM_TIMEOUT_MS`  | Tutor upstream timeout                                                                    | `120000` milliseconds                                                                                    |

FRQ grading defaults to `anthropic` (`claude-haiku-5-5`) and has its own provider
setting (`AYC_GRADER_PROVIDER`), independent of `AYC_TUTOR_PROVIDER`. The grader
permits up to 40 new AI grades per user in a rolling 24-hour period. See
[`tutor.md`](tutor.md#ai-grading) for grader behavior and model selection.

Vertex AI (`gemini`) is archived (ADR-0007). When re-enabled, it uses server-side
Application Default Credentials (`gcloud auth application-default login` once on the
host) and bills Vertex AI usage to the selected Google Cloud project. See
[`tutor.md`](tutor.md#re-enabling-vertex-archived) for project and model setup.

### Switching providers

Production reads configuration from `~/.config/ayc/ayc.env` (mode `0600`, outside the
repository so keys are never committed).

- **Claude Haiku 5.5 (default):** Add `ANTHROPIC_API_KEY=<key>` to
  `~/.config/ayc/ayc.env` without committing it anywhere in the repo, leave
  `AYC_TUTOR_PROVIDER` and `AYC_GRADER_PROVIDER` unset (or set to `anthropic`), and
  restart `ai.ayc.web`. Run `pnpm ayc doctor` to confirm `ANTHROPIC_API_KEY` is set.
- **Re-enabling Vertex AI (archived):** Add `AYC_TUTOR_PROVIDER=gemini`,
  `AYC_GRADER_PROVIDER=gemini`, and `AYC_GCP_PROJECT` (if not in ADC
  `quota_project_id`) to `~/.config/ayc/ayc.env`, ensure ADC is signed in on the host
  with `gcloud auth application-default login`, and restart `ai.ayc.web`.

The setup command records the deployed short Git SHA in `~/.config/ayc/commit`; the web wrapper exports it as `AYC_COMMIT` for `/api/health`.

## Deploy

```sh
bash scripts/setup.sh
```

This fast-forwards from `origin` (`--no-pull` skips that), installs the frozen pnpm workspace, builds the app, copies the standalone static assets, records the commit, restarts `ai.ayc.web`, waits up to 60 seconds for local health, and runs smoke checks. Add `--https` to publish with Tailscale Serve on port `8443`:

```sh
bash scripts/setup.sh --https
```

The publish command is `tailscale serve --bg --https=8443 http://127.0.0.1:8790`. It does not modify ports `80` or `443`.

The database package applies pending migrations when the web app opens PGlite. On
deploy, every migration in `packages/db/migrations` not yet recorded as applied in
the database migration journal is applied in order before the application uses the
database. The migrations from `0006_mock_exams.sql` through
`0012_flashcard_first_reviewed.sql` form the current schema upgrade set; ship them
together with the matching app code and allow startup to apply them. Do not apply an
individual file by hand or skip a file. Check
the ordered migration journal at `packages/db/migrations/meta/_journal.json` when
reviewing a future upgrade.

## Checks and backup

```sh
pnpm ayc doctor
bash scripts/smoke.sh
bash scripts/smoke.sh 'https://<magicdns>:8443'
pnpm ayc backup
pnpm ayc backup --dir ~/ayc-backups
```

After deploying, run the first backup by hand from the production checkout with
`bash scripts/backup.sh`; the default `~/ayc-backups` directory does not exist yet.

`ayc doctor` reports LaunchAgent state. It also reports whether the footprint agent
is loaded, and reports whether `ANTHROPIC_API_KEY` is set when `anthropic` is in use.
It verifies that port `8790` has only a `127.0.0.1` listener, checks
`/api/health`, checks the Tailscale Serve `:8443` endpoint, confirms the data
directory is writable, and checks the env file mode. `scripts/smoke.sh` checks
health (`ok:true`, `db:"ok"`), the home title, the Physics 1 route, and Tailscale
Serve status. For a live app, use `scripts/backup.sh`: it asks the owning web
process to create the archive and uses the CLI only if it cannot connect. In
Tailscale auth mode it needs `AYC_OWNER_EMAIL`. Run `ayc backup` only after
stopping the app. Backups are timestamped, mode `0600`, stored in a mode `0700`
directory, and the newest seven are retained.

Restore only while `ai.ayc.web` is stopped. The CLI also checks the local health endpoint and open files under the target `pg/`, including when `--force` is supplied. Choose the newest archive in a directory or one archive file:

```sh
pnpm ayc restore --from ~/ayc-backups --into ~/.local/share/ayc
pnpm ayc restore --file ~/ayc-backups/ayc-2026-10-05T01-02-03.004Z.tar.gz --into ~/.local/share/ayc --force
```

`--force` is required to replace non-empty database data. The restore target must be a dedicated absolute data directory, not `/` or your home directory.
After the archive is verified, an existing `pg/` directory is moved to a sibling
named `pg.pre-restore-<UTC timestamp>` before the staged database is installed.

## Checks you can reproduce

From the repository root, run the desktop and Pixel 7 axe sweeps together:

```sh
pnpm --filter @ayc/web exec playwright test --project=dev --project=mobile e2e/accessibility.spec.ts e2e/accessibility.mobile.spec.ts
```

They check the shared routes plus saved practice and mock-exam states against
WCAG 2 A and AA. The Pixel 7 sweep also checks a deterministic wide stimulus
table. Each test writes its project and state to an isolated file under
`apps/web/test-results/axe-summaries/`. Playwright's global teardown combines
those records into `apps/web/test-results/axe-summary.json` automatically when
the e2e run finishes.

To measure answer and mock-submit latency, follow the setup in
[`performance.md`](performance.md#reproduce), then run
`node scripts/measure-latency.mjs http://127.0.0.1:8797 owner@e2e.test` from the
repository root.

To run the grader evaluation with the default Claude Haiku 5.5 grader, export
`ANTHROPIC_API_KEY` (or source `~/.config/ayc/ayc.env`) and run from
`packages/content` (`AYC_GRADER_PROVIDER` defaults to `anthropic`):

```sh
AYC_GRADER_PROVIDER=anthropic node --import tsx ../../apps/web/scripts/grader-eval.ts
```

To audit the first acceptable and unacceptable scoring note for every fully
annotated FRQ with the default grader, run from `packages/content`:

```sh
AYC_GRADER_PROVIDER=anthropic node --import tsx ../../apps/web/scripts/note-audit.ts
```

Use `--dry-run` to inspect assembled answers without grader calls. To run either
command against the archived Vertex AI (`gemini`) provider instead, follow the ADC
setup in [`tutor.md`](tutor.md#re-enabling-vertex-archived) and set
`AYC_GRADER_PROVIDER=gemini`.

## Ports

| Port        | Service                        | Binding/publication                                     |
| ----------- | ------------------------------ | ------------------------------------------------------- |
| `8790`      | AYC production web             | `127.0.0.1` only; reserved for the LaunchAgent          |
| `8795`      | AYC development and Playwright | `127.0.0.1` only; Playwright starts its own server here |
| `8791`      | Tutor bridge API               | `127.0.0.1` only                                        |
| `8792`      | Tutor bridge login             | `127.0.0.1` only; forward from the owner's laptop       |
| `8443`      | Public AYC HTTPS               | Tailscale Serve to `127.0.0.1:8790`                     |
| `80`, `443` | Another app on this node       | Leave unchanged                                         |

`pnpm dev` defaults to port `8795`; Playwright starts its own server on `8795` and
does not reuse an existing server. The Playwright Tailscale-auth project also starts
a built standalone server on port `8796`. Keep `8790` for the production LaunchAgent
only.

## Troubleshooting

If the Tailscale site returns HTTP `421 Misdirected Request`, check
`AYC_PUBLIC_URL` in `~/.config/ayc/ayc.env`. Its hostname must match the public
request Host exactly; a missing or incorrect value blocks all requests through
Tailscale. The request gate allows loopback hostnames for local access and does not
allow other `*.ts.net` names. After correcting the value, restart `ai.ayc.web` so
`scripts/run-web.sh` loads the updated environment.

The standalone Next.js process may be named `next-server`, so `pkill -f server.js` may not find it. To identify the process listening on the production port, run:

```sh
lsof -nP -iTCP:8790 -sTCP:LISTEN
```

## Logs and nightly doc sync

Web logs are at `~/.local/share/ayc/logs/web.log`; doc-sync logs are at
`~/.local/share/ayc/logs/docsync.log`. The `ai.ayc.docsync` LaunchAgent runs
`scripts/doc-sync.sh` daily at 21:00 local time. If `AYC_VAULT_DIR` is set, it
pushes unpublished commits on `main`, adds today's commit subjects and
`ayc doctor` result to `Projects/AYC/AYC Log.md` if today's heading is absent,
and updates `Last synced:` in `Projects/AYC/AYC.md`. It does not run Git inside
the vault.

Preview doc sync without changing files or pushing:

```sh
scripts/doc-sync.sh --dry-run
```

The `ai.ayc.footprint` LaunchAgent runs
`scripts/footprint-guard.sh --report-only --fail-on-leftovers --notify` daily
at 09:15, deletes nothing, logs to `~/.local/share/ayc/logs/footprint.log`, and
posts a notification when AYC is over budget or a worker worktree is left
over.

Run `bash scripts/footprint.sh` to measure by hand, or
`bash scripts/footprint-guard.sh --dry-run` to preview cleanup. The guard exits
0 within budget, 1 for usage or internal errors, 2 when over budget, and 3 for
leftovers with `--fail-on-leftovers`. Its budget is 8 GB real, 40 GB free, and
a warning above 20 GB shown size. Set `AYC_MAIN_DIR` to select the main checkout
when running the scripts from another copy.

## Safety

**Do not run `tailscale serve reset` on this node.** Port `8443` belongs to AYC; ports `80` and `443` belong to another app. AYC setup only publishes port `8443` and must not reset the node's Serve configuration.
