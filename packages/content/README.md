# @ayc/content

The question bank and the checks that guard it.

## Layout

```
courses/<slug>/course.yaml     course metadata (topic list, exam blueprint)
courses/<slug>/units/          per-unit lesson and flashcard files
questions/<slug>/
  stimuli.json                shared stimulus catalog (keyed by stimulusId)
  <unit>.<topic>.json         the items for one topic
src/                          the content:check rule modules
test/                         rule tests and regression fixtures
```

An item file holds a bare top-level JSON **array** of items. Each item
carries `id`, `topicId`, `kind` (`mcq` or `frq`), `difficulty`, `source`,
and for MCQs an `options` array plus an `answer` letter. Free-response
items carry a `rubric` whose `criteria` each have `points`, a `criterion`
sentence, and `scoringNotes` with `acceptable` and `unacceptable` student
answers.

## The two classes of free-response item (decision 71)

Only items that declare a College Board `frqType` are **exam FRQs**. They
fill mock free-response slots and are labelled with the official task-type
name and their points. An exam FRQ's parts and total must match its
declared 2027 task type.

Every other free-response item is **Short-answer practice**. The bank keeps
these deliberately: several are short recall or skill drills that do not
map to a May 2027 FRQ. They appear in practice with a "Short-answer
practice, N points" label and never fill a mock's free-response slots.
Their point totals are intentionally not 7, 9 or 10, and that is not a
defect. What still matters for practice items is that every asked part is
scored, no single criterion bundles two demands into one point, and the
scoring notes model real student work rather than paraphrase the criterion.

`frq-label.ts` in the web app is the single source of both labels.

## content:check

Run from the package: `pnpm content:check` (or `node --import tsx bin/content-check.ts`).
It exits non-zero on any enforcing finding and prints advisory candidates
under "Review candidates". As of the round 13 integration the whole
four-course bank reports **0 enforcing findings and 0 advisory candidates**,
so every rule below is enforced:

- stem, key-position and option form for MCQs
- scoring-note integrity (no echoing a criterion, no bundled criteria, no
  correction language in an unacceptable note)
- math markup, lost backslashes, mangled commands, percent escapes
- near-duplicate options, giveaway keys, and unacceptable notes that
  closely mirror an acceptable note (all three were promoted from advisory
  to enforcing once the bank was clean)

Unit tests: `pnpm test`.
