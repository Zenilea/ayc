---
format_version: 1
id: ADR-0001
status: accepted
created: 2026-10-06
accepted: 2026-10-06
scope: product/roadmap
---

# Finish the review loop, then build a trustworthy bank, an adaptive daily queue and an exam-score layer, in that order

## Decision

The owner chose all three directions from the 2026-10-06 brainstorm, one phase at a time, each phase fully complete before the next starts:

- Phase 0, the open harsh-review loop.
- Phase A, the trustworthy question bank.
- Phase B, the adaptive daily queue.
- Phase C, the exam-score layer.

## Problem

Seven review rounds left copy and content at 3-4/10 because generated items fall into templates. The study surfaces are many, and the plan does not adapt. Nothing yet turns mock results into an exam-score view.

## Drivers

- The exams are in May 2027.
- There is one student and one user.
- The Vertex budget is about $20.
- Gemini is the only model route.
- Formats must match the College Board May 2027 formats.
- An adaptive queue or score band built on unverified, templated items would carry their errors forward.

## Considered alternatives

- Deferring to official tools (logging AP Classroom questions, Anki export, curated links): cheapest, but it mostly tests habits. Its official-question logging can join Phase A later.
- Building the adaptive queue or the score layer first: faster visible gains, but they inherit wrong keys and noisy tags.

## Consequences

- Phases B and C wait for verified keys and learning-objective tags.
- Owner-supplied PDFs (Courses/) block their own item and do not hold up Phase B.
- Each phase ends merged to main with gates and CI green.
- Each phase passes a harsh review with every dimension at 9 or more.

## Confirmation

- Phase A's key check catches at least half of a set of known wrong keys, and its projected full-bank cost is $5 or less. Otherwise it stops.
- Phase B's mastery estimate predicts the next answer better than per-unit accuracy on replayed history.
- Phase C's score band, computed by hand for past mocks, is no wider than one AP score point.

## Revisit when

- A falsifier above fails.
- The College Board publishes 2027 format or scoring changes.
- The owner reports that the daily queue does not fit how they study.
