# Content guide

Course files live in `packages/content/courses/<slug>/`. Question banks live in
`packages/content/questions/<slug>/<unit>.<topic>.json`. The schemas in
`packages/content/src/schema.ts` are the source of truth for accepted fields.

## Course catalog

Each `course.yaml` has a `slug`, `title`, and one of the supported `accent`
values (`teal`, `green`, `indigo`, or `coral`). `exam` contains the real AP exam
`date` in `YYYY-MM-DD` form, `session` (`morning` or `afternoon`), and
`sourceUrl`. `mockExam` contains `mcqCount`, `minutes`, `sourceUrl`, and five
ordered `scoreBands`. Score bands start at score 1 and ratio 0, then increase
through scores 2 to 5. `mockExam.mcqWeight` and `mockExam.frq.weight` describe
each section's share of the composite AP estimate and must sum to 1. Its `frq`
block gives the Section II question count and minutes. Current formats are
Biology and Calculus BC: 6 FRQs in 90 minutes at 50% weight; Physics 1: 4 FRQs
in 100 minutes at 50%; Psychology: 2 FRQs in 70 minutes at 33.3%, with MCQ at
66.7%. Each unit has a positive `number`, `title`, and optional
`examWeight` string such as `8-11%`. Use a plain hyphen for a range.

## Topics

Topic YAML files sit under `units/<unit number>/topics/` and use an id such as
`1.2`, where the first number is the unit. A topic contains:

- `id` and `title`.
- `objectives`, a list of paraphrased learning objectives.
- `cedUrl`, linking to the relevant College Board Course and Exam Description.
- `keyIdeas`, a list of concise concepts students should retain.
- `lesson`, with an `explanation` and one worked `example` containing `prompt`
  and `solution`.
- `flashcards`, an optional list of at most 12 cards. Each has a topic-prefixed
  `id`, `front`, and `back`.
- `videos`, a list of `youtubeId` values and optional `startSeconds`.
- `practice`, with `official` links (each has a `label` and `url`) and an
  optional `bank` value.

## Question banks

Each JSON file contains a question object or an array of question objects. Every
question has a unique `id`, `topicId`, `kind` (`mcq` or `frq`), `stem`,
`difficulty` (1, 2, or 3), and `source` (`generated` or `official-link`). An
MCQ has `options`, each with a `key`, `text`, and `rationale`, plus an `answer`
matching one option key. An FRQ has `rubric`, a list of `points` and
`criterion` entries. Keep answer keys, rationales, and rubrics in the content
bank; the web app reveals them only after saving an attempt.

## Content checks

Run `pnpm content:check` from the repository root after editing content. It
validates every course, topic, and question against the Zod schemas, strictly
checks math delimiters and syntax, rejects en and em dashes in content strings, and prints each
course's share of MCQs whose correct answer is strictly longer than every
distractor. That share must be at most 30%, as set by decision 38.

For each MCQ, the keyed option rationale must start with exactly `Correct: `;
all other option rationales must start with exactly `Not quite: `. After that
prefix, the first character must not be a lowercase letter unless the rationale
starts with a single-letter variable followed by a non-letter, a `$` math
segment, or a word with an internal capital such as `fMRI` or `pH`. Options
should also use consistent capitalization at the start and consistent
terminal punctuation: either every prose option ends in `.`, `?`, or `!`, or
none do. Options starting with `$` math are ignored for these parallel option
checks. The checker prints counts for these rules for each course and lists
the failing question and option when it finds an issue.

Fix issues at their source and rerun the check before committing.

Video curation follows **discover → `/curate` → promote → commit**.
`pnpm curate:videos -- --course <slug> [--unit n]` searches allowlisted
channels and queues candidate IDs; add `--dry-run` to inspect without queueing.
Discovery requires `YOUTUBE_API_KEY` in `~/.config/ayc/ayc.env`. Review
candidates at `/curate`, then run `pnpm content:promote [--course <slug>]` to
append approved, unflagged IDs to topic YAML. The promote command never commits.
