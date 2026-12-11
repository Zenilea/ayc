# Performance

**Measured 2026-10-06** on the Mac Mini, against the production standalone build
with an on-disk database, Tailscale authentication and loopback HTTP. The
measurement uses `scripts/measure-latency.mjs`, which sends 50 sequential
authenticated requests to each route and fails on any non-2xx response.

| Route                                            | p50  | p95  |
| ------------------------------------------------ | ---- | ---- |
| `POST /api/answers` (practice answer)            | 2 ms | 4 ms |
| `POST /api/mock-exams/<id>/submit` (part submit) | 2 ms | 3 ms |

Both are far below anything a student would notice. AI grading and tutor replies are excluded: they
wait on the model provider (Gemini when measured on 2026-10-06; Claude Haiku 5.5 now), and their time is the model's, not the app's.

## Reproduce

1. `pnpm build`
2. Start the build on a spare port (never 8790, which is production):

   ```sh
   AUTH_MODE=tailscale AYC_OWNER_EMAIL=owner@e2e.test AYC_DATA_DIR=<empty dir> \
     HOSTNAME=127.0.0.1 PORT=8797 node apps/web/.next/standalone/apps/web/server.js
   ```

3. `node scripts/measure-latency.mjs http://127.0.0.1:8797 owner@e2e.test`

Measure again after a change to the answer or mock routes, the database layer or
the build configuration, and update this page.
