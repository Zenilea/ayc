# Mac Mini operations

## Repository location

Every script in `scripts/` and `bin/` resolves the repository root from its own
path (`BASH_SOURCE` in shell, `import.meta.url` in Node), so the checkout can live
anywhere. Nothing in `apps/`, `packages/`, `scripts/`, `bin/`, `launchd/` or
`.github/` hardcodes a directory, and CI does not depend on the checkout path.

The dev checkout is `/Users/adhitya/Projects/ayc`. It may move; if it does, no code
change is needed for builds, tests or CI. Two things do need attention, both
outside the repo:

- The **installed LaunchAgent** bakes in an absolute path at install time. After
  moving either checkout, reinstall it so `ai.ayc.web` and `ai.ayc.docsync` point
  at the new location:
  `bash scripts/install.sh` (then `launchctl kickstart` if already loaded). Until
  that is done the agents keep running the old path and will fail once it is gone.
- **Git worktrees** record the main repository's absolute path in
  `<worktree>/.git`. A worktree created before the move will not resolve afterwards.
  Recreate worktrees after moving rather than trying to repair them.

AYC runs as a per-user macOS LaunchAgent on the Mini. The production web server listens only on `127.0.0.1:8790`; development and Playwright use `127.0.0.1:8795`. Tailscale Serve publishes production on HTTPS port `8443`. The existing app using ports `80` and `443` is not managed by AYC.

## Install

From the repository checkout on the Mini, run:

```sh
bash scripts/install.sh
```

The installer creates `~/.config/ayc/ayc.env` only if it does not exist, sets the config directory to mode `0700` and the env file to `0600`, creates `~/.local/share/ayc/logs/`, renders the LaunchAgent plists with the checkout's real path, and bootstraps `ai.ayc.web` and `ai.ayc.docsync`. It preserves an existing env file. Edit the env file before exposing the site. Use `--web-only` or `--docsync-only` to install one agent. `--uninstall` boots out and removes both LaunchAgents while retaining config and application data.

## Environment

`~/.config/ayc/ayc.env` is sourced by the web and doc-sync wrappers. A `pnpm curate:videos` command run directly in a shell does not source this file automatically; load it into the current shell before discovery. This exports the values without printing them:

```sh
set -a
. "$HOME/.config/ayc/ayc.env"
set +a
pnpm curate:videos -- --course psychology
```

The file is created with mode `0600`; keep it private and do not enable shell tracing while sourcing it.

| Key | Purpose | Default |
| --- | --- | --- |
| `AUTH_MODE` | Authentication mode; Tailscale mode trusts the proxy login header | `tailscale` |
| `AYC_OWNER_EMAIL` | Owner email allowed by the Tailscale auth middleware | Empty; set before use |
| `AYC_DATA_DIR` | PGlite database directory (database files live under `pg/`) | `~/.local/share/ayc` |
| `YOUTUBE_API_KEY` | YouTube Data API v3 key exported from this env file for `pnpm curate:videos` | Empty; discovery exits with code 2 until set |
| `PORT` | Local web listener port for the production LaunchAgent | `8790` |
| `AYC_VAULT_DIR` | Optional Obsidian vault root for nightly docs sync | Empty; sync is skipped |
| `AYC_PUBLIC_URL` | Public smoke-check URL | `https://<magicdns>:8443` placeholder; replace with the Mini's MagicDNS URL |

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

## Checks and backup

```sh
pnpm exec ayc doctor
bash scripts/smoke.sh
bash scripts/smoke.sh 'https://<magicdns>:8443'
pnpm exec ayc backup
pnpm exec ayc backup --dir ~/ayc-backups
```

`ayc doctor` reports LaunchAgent state, verifies that port `8790` has only a `127.0.0.1` listener, checks `/api/health`, checks the Tailscale Serve `:8443` endpoint, confirms the data directory is writable, and checks the env file mode. `scripts/smoke.sh` checks health (`ok:true`, `db:"ok"`), the home title, the Physics 1 route, and Tailscale Serve status. Backups are written as timestamped archives and the CLI keeps the newest seven.

## Ports

| Port | Service | Binding/publication |
| --- | --- | --- |
| `8790` | AYC production web | `127.0.0.1` only; reserved for the LaunchAgent |
| `8795` | AYC development and Playwright | `127.0.0.1` only; never reused by Playwright |
| `8791` | Tutor bridge (future) | Reserved for a later phase |
| `8792` | Tutor bridge login (future) | Reserved for a later phase |
| `8443` | Public AYC HTTPS | Tailscale Serve to `127.0.0.1:8790` |
| `80`, `443` | Another app on this node | Leave unchanged |

`pnpm dev` defaults to port `8795`; Playwright starts its own server on `8795` and always disables server reuse. Keep `8790` for the production LaunchAgent only.

## Troubleshooting

The standalone Next.js process may be named `next-server`, so `pkill -f server.js` may not find it. To identify the process listening on the production port, run:

```sh
lsof -nP -iTCP:8790 -sTCP:LISTEN
```

## Logs and nightly doc sync

Web logs are at `~/.local/share/ayc/logs/web.log`; doc-sync logs are at `~/.local/share/ayc/logs/docsync.log`. The `ai.ayc.docsync` LaunchAgent runs `scripts/doc-sync.sh` daily at 21:00 local time. If `AYC_VAULT_DIR` is set, it pushes unpublished commits on `main`, adds today's commit subjects and `ayc doctor` result to `Projects/AYC/AYC Log.md` if today's heading is absent, and updates `Last synced:` in `Projects/AYC/AYC.md`. It does not run Git inside the vault. Preview it without changing files or pushing:

```sh
scripts/doc-sync.sh --dry-run
```

## Safety

**Do not run `tailscale serve reset` on this node.** Port `8443` belongs to AYC; ports `80` and `443` belong to another app. AYC setup only publishes port `8443` and must not reset the node's Serve configuration.
