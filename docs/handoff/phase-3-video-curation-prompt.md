<task>
Phase 3 of AYC: video curation. Add the owner-only curation queue, the discovery script that proposes YouTube videos per topic, and the publish-back step, so every topic can get 2–4 approved videos. Read `docs/architecture.md`, `docs/content-guide.md`, `packages/db/src/schema.ts`, `apps/web/src/components/VideoTabs.tsx`, `apps/web/src/lib/auth.ts` and `docs/decisions.md` first. Content files in `packages/content/courses/**` must not be edited by hand in this task (the promote script writes them).
</task>

<scope>
- **DB (`packages/db`)**: migration `0002_curation`: table `curation_queue` (id uuid pk, course text, topic_id text, kind text check in ('video'), payload jsonb — for videos `{youtubeId, startSeconds?, channelHint?, source: 'api'|'playlist'|'manual', note?}`, status text check in ('pending','approved','rejected') default 'pending', created_at, decided_at null, decided_by text null; unique (course, topic_id, kind, (payload->>'youtubeId'))). Table `content_flags` (id, course, topic_id, question_id text null, youtube_id text null, reason text, created_by, created_at, resolved_at null). Repository functions: `enqueueVideo`, `listQueue({course?, status?})`, `decide(id, status, by)`, `approvedVideos(course, topicId)`, `flagContent(...)`. Tests on memory PGlite.
- **Overlay (`apps/web`)**: `src/lib/content-overlay.ts` — `getTopicWithOverlay(course, id)` merges file `videos[]` with DB-approved videos (dedupe by youtubeId, file order first) and drops any youtubeId that has an unresolved `content_flags` row. Topic page uses it. Add a small "Something off with this video?" link under each video that POSTs to `/api/flags` (owner auth) and hides the video after reload.
- **Curate UI**: `/curate` (owner-only; in `AUTH_MODE=dev` always allowed) lists pending video candidates grouped by course → unit → topic, each with the embedded player (youtube-nocookie, start param), the oEmbed title/channel, Approve / Reject buttons (server actions), counters (pending/approved per course), and a filter by course. Keyboard: `a` approve, `r` reject, `j`/`k` move. Also a manual add form (course, topic, YouTube URL or ID, start time) that enqueues with `source: 'manual'` already approved. Friendly empty state when nothing is pending.
- **Discovery script** `pnpm curate:videos -- --course <slug> [--unit n] [--dry-run]` (`packages/content/bin/discover-videos.ts`): for each topic without ≥2 approved videos, query the YouTube Data API v3 `search.list` (`type=video`, `videoEmbeddable=true`, `safeSearch=strict`, `maxResults=6`, `relevanceLanguage=en`) with queries built from the course title + topic title (+ "AP" + unit title), restricted to the channel allowlist in `packages/content/curation/channels.yaml` (create it: Khan Academy, and per course: Physics 1 → Flipping Physics, Bozeman Science; Biology → Bozeman Science, Amoeba Sisters, CrashCourse; Calculus BC → Professor Leonard, 3Blue1Brown, The Organic Chemistry Tutor; Psychology → CrashCourse, Mr. Sinn, Psych Explained; store channel display names and leave `channelId` empty to be filled by a one-time `--resolve-channels` mode that uses `channels.list`/`search.list type=channel`). Rank by allowlist priority then API relevance; enqueue top 4 per topic as `pending` with `source: 'api'`. Store ONLY youtubeId, startSeconds (0), channelHint and the query used; never persist titles or descriptions from the API (titles are fetched via oEmbed at render time). Reads `YOUTUBE_API_KEY` from env; with no key, print a clear message and exit 2 without changes. `--dry-run` prints the plan. Respect quota: at most 100 search calls per run unless `--max-calls` is given.
- **Promote script** `pnpm content:promote [--course slug]` (`packages/content/bin/promote.ts`): writes all `approved` videos that are not yet in the topic YAML into `videos[]` (append, keep file order), preserving YAML formatting as best as a YAML library allows, prints a summary of changed files, and does NOT commit (the supervisor commits). Rejected or flagged ids are never written.
- **Docs**: `docs/content-guide.md` section "Curating videos" (flow: discover → /curate → promote → commit), `docs/operations.md` env `YOUTUBE_API_KEY` (read from `ayc.env`), CHANGELOG `[Unreleased]` Phase 3 bullets. Decision #11 in `docs/decisions.md`: "Video candidates are stored as IDs only; titles come from oEmbed at render; approvals live in the database and are promoted to files by `content:promote`."
- **Tests**: DB repository tests; overlay unit test (file + approved + flagged); discovery script unit test with a mocked fetch (no network) covering query building, allowlist ranking, no-key exit code 2, and the 100-call cap; promote script test on a temp copy of a topic file; Playwright: `/curate` renders with a seeded pending item in dev mode and approve moves it to approved (seed via a test-only API route guarded by `AUTH_MODE=dev`), topic page shows the approved video and hides it after a flag.
</scope>

<acceptance_criteria>
1. `pnpm lint typecheck test content:check build` exit 0; migration 0002 applies on a fresh memory DB and on an existing 0001 DB.
2. `pnpm curate:videos -- --course psychology --dry-run` without `YOUTUBE_API_KEY` exits 2 with a clear message and writes nothing.
3. `/curate` is 403 in `AUTH_MODE=tailscale` without the owner header (middleware test) and works in dev.
4. Overlay never shows a flagged or rejected video; file videos always come first.
5. `content:promote` is idempotent (second run changes nothing) and never touches files for courses not passed.
6. No API-sourced title/description is persisted anywhere (grep the schema and scripts).
7. Conventional commits on `main` with trailer `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`; no push.
</acceptance_criteria>

<verification_loop>
Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm content:check`, `pnpm build`, and the two script dry runs. You cannot run Playwright; write the specs and say so. Paste final lines.
</verification_loop>

<action_safety>
Stay inside the repo. No network calls in tests. Do not edit `scripts/`, `bin/`, auth code, or topic YAML by hand. No pushes or tags.
</action_safety>

<output_contract>
Report: what was built, commits, verification results, unverified items, deviations, risks.
</output_contract>
