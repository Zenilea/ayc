# The tutor

The tutor answers questions about the four AYC courses. It is deliberately split in
two, because of one hard constraint.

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

| Provider | What it is | When |
| --- | --- | --- |
| `mock` | Deterministic in-process replies. Emits one tool call, then answers. | Default, tests, and working without credentials |
| `siwc` | Forwards through the bridge to the Responses API | When `AYC_TUTOR_PROVIDER=siwc` and a secret is set |

`mock` is the default so a fresh checkout runs with no credentials and no bridge
running. It is a test double, not a model, and it says so in the UI.

## Bridge configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `AYC_TUTOR_PROVIDER` | `mock` | `mock` or `siwc` |
| `AYC_TUTOR_SECRET` | unset | Shared secret the web app must present |
| `AYC_TUTOR_CLIENT_ID` | unset | OAuth client id, from OpenAI's interest form |
| `AYC_BRIDGE_URL` | `http://127.0.0.1:8791` | Where the web app reaches the bridge |
| `AYC_BRIDGE_API_PORT` | `8791` | Model proxy port |
| `AYC_BRIDGE_LOGIN_PORT` | `8792` | OAuth callback port |
| `AYC_TUTOR_TOKEN_PATH` | `~/.config/ayc/tutor.json` | Token file, always `0600` |
| `AYC_TUTOR_UPSTREAM_TIMEOUT_MS` | `120000` | Timeout for each request to the Responses API |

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
curl -s http://127.0.0.1:8791/health
```

Tokens are written by an atomic temporary-file replacement in a `0700` directory;
the temporary and final files are `0600`. A umask can only remove permission bits.
The explicit chmod also tightens an existing loose token file, and atomic replacement
prevents a partially written token file. The PKCE verifier is never written to disk.

## The five modes

| Mode | What it does |
| --- | --- |
| Explain it | Walks through the idea on screen, one step at a time |
| Quiz me | One question at a time, waiting for each answer |
| Walk me through this unit | Goes through the unit in order, asking before moving on |
| Check my FRQ | Scores a free-response answer against the rubric, criterion by criterion |
| Teach it back to me | Asks you to explain it back, then corrects |

In quiz mode the tutor climbs a four-rung hint ladder and only climbs when it has to:
nudge, targeted hint, worked step, full solution.

## Tools

Owned by the web app, not the bridge.

| Tool | Notes |
| --- | --- |
| `get_topic` | Objectives, key ideas, official practice links |
| `get_question` | One bank item with its keyed answer and rubric |
| `next_question` | A question the student has **not** answered. Withholds the key on purpose, so the tutor cannot quiz out of an answer it already has |
| `grade_frq` | Returns the rubric. Awards nothing itself: a rubric is a checklist for the tutor to reason through out loud, not an answer key |
| `log_misconception` | Records a sticking point in the student's own words |
| `list_units` | Units and topic counts |

`grade_frq` needs the text the student actually wrote and refuses an empty answer,
because a score against an empty string is worse than no score.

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
  `grade_frq` likewise records the student's text before returning the rubric.
  `get_question` includes keyed answers, rationales, and rubrics only for questions
  the student has already attempted.
- A conversation is per topic and per thread. Changing topic starts fresh.
- Only `user` and `assistant` text is replayed as history. Tool traffic is stored for
  the audit trail but not replayed, because replaying it would need the exact tool
  schemas that produced it.
- A supplied thread id must be a UUID for a thread owned by the caller in the same
  course and topic; malformed ids return 400 and unavailable threads return 404.

## Verifying it

```bash
pnpm --filter @ayc/tutor-bridge test   # 33 tests: access control, PKCE, tokens, mock
pnpm --filter @ayc/web test            # includes SSE parsing, the loop, the route
pnpm e2e                               # includes all five modes and the token-leak check
```

The e2e suite fails if any `/api/tutor` response body matches a token shape.
