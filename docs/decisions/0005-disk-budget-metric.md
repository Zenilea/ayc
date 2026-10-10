---
format_version: 1
id: ADR-0005
status: accepted
created: 2026-10-09
accepted: 2026-10-09
scope: ops/disk-budget
---

# Block on real disk use and free space; warn on Finder's shown size

## Decision

The guard blocks a new round when AYC's real (unshared) usage exceeds 8 GB or disk free space falls below 40 GB. It always reports shown size and warns when shown size exceeds 20 GB.

## Problem

Real and shown size differ several-fold because Finder counts node_modules clones at full size. A budget on the wrong number either misses real growth or blocks rounds over space that does not exist.

## Drivers

- Baseline is about 3 GB real and 3.7 GB shown.
- A round whose only build is the integration worktree adds about 1 GB real.
- The owner judged AYC by Finder's figure.

## Considered alternatives

- Real usage only: accurate, but Finder can show alarming numbers with no warning.
- Shown size only: matches Finder, but trips on clones that cost nothing and blocks rounds needlessly.

## Consequences

Thresholds live in one place in the guard and can be changed with a new Decision.

## Confirmation

On the Mini at baseline the guard passes; fixtures over each threshold block or warn as stated.

## Revisit when

The thresholds trip during normal rounds, or the disk changes.
