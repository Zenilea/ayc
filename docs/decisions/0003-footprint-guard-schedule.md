---
format_version: 1
id: ADR-0003
status: accepted
created: 2026-10-09
accepted: 2026-10-09
scope: ops/footprint-guard-schedule
---

# Run the footprint guard at round open and close, plus a daily report-only launchd check

## Decision

The round script runs the guard at open and close, where it may delete unused generated output. A daily ai.ayc LaunchAgent runs it in report-only mode: it never deletes, and it notifies the owner when AYC is over budget or worktrees are left over. The owner approves installing it.

## Problem

Checks at round time depend on orchestrators using the round script. Ad-hoc, crashed or OpenCode sessions can bypass them.

## Drivers

- launchd changes need owner approval.
- Deleting .next while a build or dev server uses it breaks that run.

## Considered alternatives

- On-demand only: no new LaunchAgent, but nothing catches rounds that bypass the script.
- A daily job that also deletes generated output: the strongest backstop, but it can race a live build or dev server.

## Consequences

One more ai.ayc LaunchAgent and an occasional notification. Scheduled runs never delete anything.

## Confirmation

A scheduled run over a fixture that exceeds the budget notifies and deletes nothing.

## Revisit when

Report-only runs keep flagging leftovers that nobody cleans up.
