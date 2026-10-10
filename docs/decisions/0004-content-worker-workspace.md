---
format_version: 1
id: ADR-0004
status: accepted
created: 2026-10-09
accepted: 2026-10-09
scope: ops/content-worker-workspace
---

# Content workers get a worktree without node_modules

## Decision

Content workers get a normal checkout (about 30 MB) and no node_modules. They run content:check with the main checkout's installed tools by absolute path and a root option, never through pnpm. Code workers get node_modules, installed by the round script outside the Codex sandbox.

## Problem

Each worker's node_modules shows as about 625 MB in Finder, which is how 136 worktrees showed as about 110 GB. A worker that runs pnpm in the sandbox can strip an install.

## Drivers

- The owner judged AYC by Finder's figure.
- node_modules clones cost almost no real disk.
- content:check needs yaml, zod and katex from node_modules, and resolves its content root from its own location (packages/content/bin/content-check.ts:31).

## Considered alternatives

- Keep node_modules clones in content workers: no code change and content:check runs in place, but Finder still shows about 0.65 GB per worker and the pnpm risk remains.
- Sparse checkouts: the checkout is only about 30 MB, so little is saved for extra complexity.

## Consequences

content:check needs a root option. The Codex sandbox must be able to read the main checkout, which is unverified.

## Confirmation

From inside codex exec -s workspace-write, in a worktree with no node_modules, the main checkout's tools validate that worktree's content rather than main's.

## Revisit when

The sandbox cannot read the main checkout, or content:check gains dependencies that do not resolve this way.
