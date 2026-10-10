---
format_version: 1
id: ADR-0002
status: accepted
created: 2026-10-09
accepted: 2026-10-09
scope: ops/disk-footprint
---

# Bound AYC's disk use with self-cleaning rounds, build-free workers and a footprint guard

## Decision

The owner chose all three directions from the 2026-10-09 brainstorm, built together:

- A. Self-cleaning rounds: every worker worktree is created through one round script; round open checks the budget and leftovers, and round close prunes merged worktrees and generated output and reports anything kept.
- B. Build-free workers: workers never run next build, next dev or e2e; only the round's integration worktree and CI do.
- C. Footprint guard: one command measures real and shown usage, deletes only unused regenerable output, and blocks a new round over a disk budget.

## Problem

Sixteen rounds of about 10 parallel workers each left their worktree behind. 136 accumulated: about 110 GB as Finder counts it and about 25 GB real, mostly apps/web/.next from worker builds. The manual rules in docs/operations.md enforce nothing. A handoff kept in /tmp was lost, and a sandboxed pnpm exec stripped the main checkout's node_modules.

## Drivers

- The Mac Mini has a 228 GB disk shared with production.
- Rounds of about 10 workers continue.
- Codex cannot run next build or e2e and must not run pnpm.
- CI already runs build and e2e on every push.
- Finder, du and Storage settings count node_modules clones at full size.
- The owner approves destructive and outward-facing actions.

## Considered alternatives

- Stronger manual rules only: cheapest, but it is the setup that already failed.
- A capped APFS volume or disk image: clones do not work across volumes, so node_modules would become real copies and real use would rise.
- A fixed pool of 3-4 reusable worktrees: cuts parallelism to cap a cost that A and B remove. Kept as a fallback.
- Workers on the Windows PC: every exchange is an owner-approved push, and it adds a second platform.

## Consequences

- Rounds must use the round script; orchestrator templates say so.
- Workers lose local builds and the dev server; feedback for app code comes from the integration worktree and CI.
- The guard can block a round from starting until cleanup is done.

## Confirmation

- A trial round with one worker killed by SIGKILL returns to the pre-round footprint after round close.
- The guard's reported reclaimed space matches the change in df free space within 10%.
- No worker worktree contains apps/web/.next during a round.

## Revisit when

- A confirmation check fails.
- Workers move off the Mini or round width changes materially.
- Next.js changes where build output goes.
