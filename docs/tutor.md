# The tutor

The tutor answers questions about the four AYC courses. Students can open the shared
chat from a topic or use `/tutor` to pick a course and topic, start a conversation,
and return to one of their recent threads.

## Why there is a separate process

Sign in with ChatGPT requires an OAuth redirect that must be an **HTTP loopback on
127.0.0.1**, and the resulting tokens have to live on the user's own machine. A
hosted web process cannot do that. So the model call cannot live in the web app.

That gives two processes with a very narrow seam between them:

```
web app  ──POST /v1/responses──▶  tutor-bridge  ──▶  Responses API
   │                                  │
   │ owns the prompt, the tools,      │ holds the token, forwards the body
   │ the loop, the database           │ and nothing else
```

`apps/tutor-bridge` holds the token and forwards the request. It holds **no business
logic** and never opens the database. The web app owns the system prompt, the tool
definitions, the agent loop, and every tool call. The web app therefore never sees an
OpenAI token.

## Providers

| Provider    | What it is                                                           | When                                                                         |
| ----------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `mock`      | Deterministic in-process replies. Emits one tool call, then answers. | Tests/e2e, or local development with `AYC_TUTOR_PROVIDER=mock`               |
| `anthropic` | Calls Claude Haiku 5.5 through the Claude API from the web server    | Default when unset outside tests/e2e, or when `AYC_TUTOR_PROVIDER=anthropic` |
| `gemini`    | Calls Gemini on Vertex AI from the web server using ADC              | Archived; used only when `AYC_TUTOR_PROVIDER=gemini` (see below)             |
| `chatgpt`   | Forwards through the bridge to the Responses API                     | When `AYC_TUTOR_PROVIDER=chatgpt` and a secret is set                        |

When `AYC_TUTOR_PROVIDER` is unset, the provider is `anthropic`; automated tests and e2e (`NODE_ENV=test` or `AYC_DATA_DIR=memory`) use `mock`. `mock` is a test double, not a model, and is rejected in production. In production, a missing `ANTHROPIC_API_KEY` (for `anthropic`) or missing `AYC_TUTOR_SECRET` (for `chatgpt`) is a configuration error; outside production both fall back to `mock`. The legacy provider name `siwc` remains accepted as an alias for `chatgpt`.

## Claude Haiku 5.5 (default)

Claude Haiku 5.5 (`claude-haiku-5-5`) through the Claude API is the default engine for both the tutor and the FRQ grader (ADR-0007). Put `ANTHROPIC_API_KEY` in the server environment; the key is read at request time and never sent to the browser. The tutor streams from the Messages API with the same tools. The grader forces one `record_grade` tool call, reads its input as the grade, and applies the same schema and clamping checks as the archived Vertex path.

For local end-to-end checks without a key or spend, `ANTHROPIC_BASE_URL` can point both at a loopback stand-in for the Messages API (for example `http://127.0.0.1:8799`). Only `https://api.anthropic.com` and loopback addresses are accepted, so the key is never sent to another host.

| Variable                         | Default                                                                      | Meaning                                                                                               |
| -------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `AYC_TUTOR_PROVIDER`             | `anthropic`; `mock` in tests/e2e                                             | `anthropic`, `gemini` (archived), or `chatgpt`                                                        |
| `ANTHROPIC_API_KEY`              | unset                                                                        | Claude API key; required in production for `anthropic`                                                |
| `AYC_ANTHROPIC_MODEL`            | `claude-haiku-5-5`                                                           | Allowlisted Claude model (`claude-haiku-5-5`)                                                         |
| `AYC_GRADER_PROVIDER`            | `anthropic`; `mock` in tests/e2e                                             | Independent FRQ grader provider: `anthropic`, `gemini` (archived), or `mock` (rejected in production) |
| `AYC_GRADER_MODEL`               | `AYC_ANTHROPIC_MODEL` (`claude-haiku-5-5`); `AYC_GEMINI_MODEL` when `gemini` | Optional allowlisted model override for FRQ grading                                                   |
| `AYC_TUTOR_UPSTREAM_TIMEOUT_MS`  | `120000`                                                                     | Timeout in milliseconds for each model request                                                        |
| `AYC_GCP_PROJECT`                | ADC `quota_project_id`                                                       | Google Cloud project for archived Vertex AI (`gemini`)                                                |
| `AYC_GCP_LOCATION`               | `global`                                                                     | Vertex AI location for archived `gemini`                                                              |
| `AYC_GEMINI_MODEL`               | `gemini-3.8-flash`                                                           | Archived Gemini allowlist: `gemini-3.1-pro-preview`, `gemini-3.8-flash`                               |
| `GOOGLE_APPLICATION_CREDENTIALS` | `~/.config/gcloud/application_default_credentials.json`                      | Optional ADC file path for archived `gemini`                                                          |

FRQ grading has its own provider setting (`AYC_GRADER_PROVIDER`) and does not follow `AYC_TUTOR_PROVIDER`. When unset, it uses `anthropic` (or `mock` in tests and `AYC_DATA_DIR=memory` runs). It works independently even when the tutor uses the ChatGPT bridge. Set `AYC_GRADER_PROVIDER=mock` only for local development or tests; `mock` is rejected in production.

### Re-enabling Vertex (archived)

Vertex AI (`gemini`) is archived after the November 2026 credit window (ADR-0007). The provider stays in the code behind explicit configuration. To re-enable Vertex for both the tutor and FRQ grading, set:

```sh
AYC_TUTOR_PROVIDER=gemini
AYC_GRADER_PROVIDER=gemini
AYC_GCP_PROJECT=<your-gcp-project-id>
AYC_GCP_LOCATION=global
AYC_GEMINI_MODEL=gemini-3.8-flash
```

You can omit `AYC_GCP_PROJECT` if your ADC file already sets `quota_project_id`. The web server reads Application Default Credentials (ADC) and keeps all credential material server-side. For a one-time local sign-in, run:

```sh
gcloud auth application-default login
```

Set `GOOGLE_APPLICATION_CREDENTIALS` only when the ADC file is somewhere other than `~/.config/gcloud/application_default_credentials.json`. ADC can use `authorized_user` credentials from the gcloud login or a `service_account` credential file; access tokens are cached in memory and refreshed before expiry, and tokens and private keys are never sent to the browser. Vertex AI usage is billed to the selected Google Cloud project.

### Grader evaluation

The golden set has 20 student responses (82 rubric criteria), with expected points for each criterion. It exits unsuccessfully when exact criterion agreement is below 85% by default; `AYC_GRADER_EVAL_MIN_EXACT` can set a threshold between 0 and 1.

| Provider / model                         | Status / date  | Exact agreement  | Within 1 point | Notes                                                |
| ---------------------------------------- | -------------- | ---------------- | -------------- | ---------------------------------------------------- |
| `anthropic` / `claude-haiku-5-5`         | Run 2026-12-11 | 81 of 82 (98.8%) | 82 of 82       | PLAN-0003 W-003; 20 calls, about $0.01               |
| `gemini` / `gemini-3.8-flash` (archived) | Run 2026-11-19 | 82 of 82 (100%)  | 82 of 82       | Vertex AI run during the November 2026 credit window |

On 2026-12-11 the 82-criterion evaluation on Haiku 5.5 (PLAN-0003 W-003) scored 81 of 82 criteria exactly (98.8%) and 82 of 82 within one point, above the 85% threshold. It made 20 calls (36,239 input and 9,305 output tokens), about $0.01. The Claude grader request sends no `temperature`, because Haiku 5.5 rejects it with HTTP 400. To re-run it, export `ANTHROPIC_API_KEY` and run from `packages/content`:

```sh
AYC_GRADER_PROVIDER=anthropic node --import tsx ../../apps/web/scripts/grader-eval.ts
```

For the archived Vertex result on 2026-11-19 (`gemini-3.8-flash`), all 82 criteria scored exactly (100%) and 82 of 82 within one point. The Vertex 403 seen on 2026-10-07 did not occur on that run (though a later 403 stopped the bulk verification runs; see the [Vertex usage archive](handoff/rounds/2026-12-11-vertex-usage-archive/README.md)). An earlier run on 2026-10-07 scored 38 of 82 (46.3%) because the 20 golden answers predated that day's stem rewrites; all 20 answers were rewritten against the current stems and rubrics. Earlier results on the old 70-criterion fixture were 69 of 70 after the round 8 scoring-note fixes (2026-10-06), after 70 of 70 (round 4), 69 of 70 (round 6), and 69 of 70 (round 7).

The golden set contains only full-credit answers, so it detects a grader that under-scores correct work but not one that over-scores weak work. Partial-credit and wrong-answer cases are still to be added (PLAN-0001 W-005). CI cannot run the evaluation because CI has no API keys or Google Cloud credentials, so it is run by hand after rubric or prompt changes. Re-check the golden answers whenever a stem or rubric in the golden set changes.

To run against the archived Vertex path from `packages/content` with ADC configured:

```sh
AYC_GRADER_PROVIDER=gemini node --import tsx ../../apps/web/scripts/grader-eval.ts
```

## Bridge configuration

| Variable                        | Default                          | Meaning                                           |
| ------------------------------- | -------------------------------- | ------------------------------------------------- |
| `AYC_TUTOR_PROVIDER`            | `anthropic`; `mock` in tests/e2e | `anthropic`, `gemini` (archived), or `chatgpt`    |
| `AYC_TUTOR_SECRET`              | unset                            | Shared secret the web app must present            |
| `AYC_TUTOR_CLIENT_ID`           | unset                            | OAuth client id, from OpenAI's interest form      |
| `AYC_BRIDGE_URL`                | `http://127.0.0.1:8791`          | Where the web app reaches the bridge              |
| `AYC_BRIDGE_API_PORT`           | `8791`                           | Model proxy port                                  |
| `AYC_BRIDGE_LOGIN_PORT`         | `8792`                           | OAuth callback port                               |
| `AYC_TUTOR_TOKEN_PATH`          | `~/.config/ayc/tutor.json`       | Token file, always `0600`                         |
| `AYC_TUTOR_UPSTREAM_TIMEOUT_MS` | `120000`                         | Timeout for each upstream model or bridge request |

There is deliberately **no** host variable. The bridge binds `127.0.0.1` and will not
listen on a routable interface, because it proxies a paid plan.

## Access control

`POST /v1/responses` requires all three:

1. **A shared secret.** Compared in constant time. With no secret configured the route
   returns `503` and serves nobody: nobody can prove they are allowed, so nobody is
   allowed.
2. **A loopback peer.** Checked on `request.socket.remoteAddress`, not a header. A
   header claiming loopback is exactly what an off-host caller would send.
3. A valid token, refreshed on demand.

`GET /health` needs no secret, because it returns only `{provider, signedIn,
tokenFresh}` and never any part of a token.

The API listener on `8791` serves `/v1/*` and `/health`. The login listener on
`8792` serves `/auth/*` and `/health`. Both reject non-loopback peers before route
handling.

## Sign in (needs the client id)

Until OpenAI issues a client id there is no live `siwc` path. When there is:

```bash
# 1. Forward the callback port from your laptop, since the Mini is headless.
ssh -L 8792:127.0.0.1:8792 <mini>

# 2. On the laptop, open the login URL.
open http://127.0.0.1:8792/auth/login

# 3. Check it worked. `signedIn: true` and `tokenFresh: true`.
curl -s http://127.0.0.1:8792/health
```

Tokens are written by an atomic temporary-file replacement in a `0700` directory;
the temporary and final files are `0600`. A umask can only remove permission bits.
The explicit chmod also tightens an existing loose token file, and atomic replacement
prevents a partially written token file. The PKCE verifier is never written to disk.

## The five modes

| Mode                      | What it does                                                             |
| ------------------------- | ------------------------------------------------------------------------ |
| Explain it                | Walks through the idea on screen, one step at a time                     |
| Quiz me                   | One question at a time, waiting for each answer                          |
| Walk me through this unit | Goes through the unit in order, asking before moving on                  |
| Check my FRQ              | Scores a free-response answer against the rubric, criterion by criterion |
| Teach it back to me       | Asks you to explain it back, then corrects                               |

In quiz mode the tutor climbs a four-rung hint ladder and only climbs when it has to:
nudge, targeted hint, worked step, full solution.

## Tools

Owned by the web app, not the bridge.

| Tool                | Notes                                                                                                                               |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `get_topic`         | Objectives, key ideas, official practice links                                                                                      |
| `get_question`      | One bank item with its keyed answer and rubric                                                                                      |
| `next_question`     | A question the student has **not** answered. Withholds the key on purpose, so the tutor cannot quiz out of an answer it already has |
| `grade_frq`         | Uses the shared FRQ grader, saves the grade with the attempt, then returns each criterion and its saved score                       |
| `log_misconception` | Records a sticking point in the student's own words                                                                                 |
| `list_units`        | Units and topic counts                                                                                                              |

`check_answer` and `grade_frq` verify that the proposed answer occurs in the latest
user message before writing an attempt. The FRQ tool uses the same `gradeFrq` path as
practice and persists the returned grade against the saved attempt.

## Guardrails

In the system prompt, and stated in `src/lib/tutor/prompt.ts`:

- Stays inside the four AYC courses.
- Never presents an answer as official. College Board material is linked, not reproduced.
- Will not write a graded essay or finished assessed work.
- Shows mathematics in LaTeX.
- Keeps replies short unless asked for more.
- Says when it is unsure instead of guessing.
- Does not invent progress the student has not made.

## Limits

- The loop allows at most **six model turns** in one reply (including turns with tool
  calls) and reports when it reaches that ceiling.
- Each model turn can execute at most four tool calls, and one request can execute at
  most eight. Excess calls receive a tool error result. Misconception notes are
  trimmed to 280 characters, with at most three saved per request.
- `next_question` withholds all keyed material and directs the tutor to call
  `check_answer` only after the student states an answer. `check_answer` records that
  answer before returning correctness, the keyed answer, and its rationale.
  `grade_frq` runs the shared grader and saves the student's attempt and grade before
  returning criterion-level feedback.
  `get_question` includes keyed answers, rationales, and rubrics only for questions
  the student has already attempted.
- A conversation is per topic and per thread. Changing topic starts fresh.
- Only `user` and `assistant` text is replayed as history. Tool traffic is stored for
  the audit trail but not replayed, because replaying it would need the exact tool
  schemas that produced it.
- The browser reads SSE messages only after a complete event boundary. It announces
  completed replies to assistive technology and reports cut-off, blocked, or empty
  model responses.
- Closing the client stream aborts upstream provider work. A user message is saved
  only after its provider response resolves.
- A supplied thread id must be a UUID for a thread owned by the caller in the same
  course and topic; malformed ids return 400 and unavailable threads return 404.

## Verifying it

```bash
pnpm --filter @ayc/tutor-bridge test   # 33 tests: access control, PKCE, tokens, mock
pnpm --filter @ayc/web test            # includes SSE parsing, the loop, the route
pnpm e2e                               # includes all five modes and the token-leak check
```

The e2e suite fails if any `/api/tutor` response body matches a token shape.

## AI grading

Free-response grades score each rubric criterion and return specific feedback with a short summary. The app saves one grade per answer and allows up to 40 new AI grades per user in a rolling 24-hour period. `AYC_GRADER_PROVIDER` defaults to `anthropic` (`mock` in tests/e2e; `mock` is refused in production) and runs independently of `AYC_TUTOR_PROVIDER`. `AYC_GRADER_MODEL` selects an allowlisted model for the active grader provider; if unset, grading uses `AYC_ANTHROPIC_MODEL` (`claude-haiku-5-5`) for `anthropic`, or `AYC_GEMINI_MODEL` (`gemini-3.8-flash`) when `AYC_GRADER_PROVIDER=gemini` (archived). With the default `anthropic` provider, the student's answer and the question rubric are sent to the Claude API; with `gemini` (archived), they are sent to Vertex AI in the configured Google Cloud project.
