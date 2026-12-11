# Security model

**As of 2026-10-05.** AYC runs for one owner on a Mac Mini with no other macOS
users. The public entry point is tailnet-only through Tailscale Serve. The web app
and tutor bridge bind to loopback; Tailscale Serve forwards to the web app, while
bridge traffic stays local to the Mini.

## Controls

- **Web app:** requests use the Tailscale identity header. Host allowlisting,
  JSON-only writes, `Sec-Fetch-Site` and `Origin` checks on `/api` writes, and
  anti-framing headers reduce cross-site request and framing attacks. Backup uses
  single-flight protection and a 10-minute minimum interval. Authentication modes
  fail closed when required configuration is missing or invalid.
- **Tutor bridge:** both listeners require a loopback peer and an allowed Host.
  The API also requires a shared secret with at least 32 characters. Sign in uses
  PKCE S256 and one-time state that expires after 10 minutes. The token file is
  mode `0600`, in a mode `0700` directory.
- **Claude API and Vertex AI:** the app holds one API key (`ANTHROPIC_API_KEY`) for
  the default Claude Haiku 5.5 (`anthropic`) tutor and FRQ grader, read from
  `~/.config/ayc/ayc.env` (mode `0600`, never committed, never logged, and never sent
  to the browser; `ayc doctor` reports only whether it is set or missing). Archived
  Gemini on Vertex AI (`gemini`, selectable) uses server-side Application Default
  Credentials with no key and is never sent to the browser.
- **Operations:** the installer sets the env file and token files to `0600`, config,
  data and log directories to `0700`, and removes group and other permissions under
  the data directory. Restore extracts and verifies an archive in a staging
  directory before moving the existing database aside and installing the staged
  database.

## Secret scan

**2026-10-06.** No credential was found in the repository, its history or the
built app. The scan looked for Google API keys (`AIza`), OpenAI, OpenRouter and
Anthropic keys (`sk-`, `sk-or-v1-`, `sk-ant-`), GitHub tokens (`ghp_`,
`github_pat_`), Slack tokens, AWS access keys (`AKIA`), Google OAuth access tokens
(`ya29.`), private key blocks and service-account `private_key_id` fields.

- `git grep -IE <patterns>` over tracked files: 0 matches.
- `git log --all -p -G<patterns>` over the full history: 0 matches.
- The built client bundle (`apps/web/.next/static`) and standalone server
  (`apps/web/.next/standalone`), matched at a token boundary: 0 matches.
- `.env` is ignored by Git and is not tracked.

The app now holds one API key, `ANTHROPIC_API_KEY`, for the default Claude Haiku 5.5
(`anthropic`) engine; it is read from `~/.config/ayc/ayc.env` (never committed, never
logged, and `ayc doctor` reports only set or missing). Archived Gemini on Vertex AI
(`gemini`) uses Application Default Credentials on the Mini with no API key. Repeat
the scan before each release.

## Accepted risks

1. Any process on the Mini that can reach `127.0.0.1:8790` and sends the owner's
   `Tailscale-User-Login` is treated as the owner. Same-user processes can read the
   data directory anyway; browser-based routes to it are blocked by the Host
   allowlist and the write checks.
2. A local process can start its own tutor login and bind the bridge to another
   ChatGPT account. Same-user processes can read the data directory anyway; a
   forged callback can no longer cancel the owner's sign-in.
3. The tutor's `check_answer` tool can be called with a guessed answer. It records a
   real attempt, so revealing a key costs an attempt exactly like answering in
   practice; calls are capped at 4 tool calls per turn and 8 per request.
4. `/api/health` is unauthenticated and returns version, commit, uptime and database
   status. It is reachable only from loopback and the tailnet, and backup and restore
   liveness checks depend on it.
5. The bridge's 401 path is not rate limited. The secret is at least 32 random
   characters (64 hex characters from `install.sh`), which makes guessing
   infeasible.
