# AYC question-bank brief

This is the canonical question-bank brief. All four current course banks are in the
repository. Use these requirements when adding or revising question content.

## Inputs and output

Read topic YAML files under
`packages/content/courses/<course>/units/<unit>/topics/<topic>.yaml`. Write one JSON
array per topic to `packages/content/questions/<course>/<topic>.json`.

Each question object uses the field names and kinds below:

```json
{
  "id": "psychology-1.2-q01",
  "topicId": "1.2",
  "kind": "mcq",
  "stem": "Question text; math may use LaTeX between dollar signs",
  "options": [
    {
      "key": "A",
      "text": "Option text",
      "rationale": "Why this option is right or wrong."
    }
  ],
  "answer": "A",
  "difficulty": 1,
  "source": "generated"
}
```

MCQs have exactly four options keyed A–D, a keyed answer, and a one-sentence
rationale for every option. FRQs use `"kind": "frq"` and a `rubric` array instead
of `options` and `answer`. Each rubric item has `points` and `criterion` fields.

For a complete topic set, write eight MCQs and two FRQs. The MCQs use difficulty
mix 3×1, 3×2, 2×3; the FRQs use difficulty 2 and 3. Assign ids q01–q08 to MCQs and
q09–q10 to FRQs. Each FRQ has three to five criteria worth one or two points each.

## Quality requirements

- Target the topic's objectives and key ideas, covering them across the set without
  drifting outside the topic.
- Use AP-style questions with a clear, unambiguous answer. Scenarios are useful when
  they fit the concept. Distractors should reflect plausible misunderstandings.
- Write original questions. Do not reproduce released College Board, Khan Academy,
  or textbook questions. Describe any needed figure, graph, or table in the stem.
- Avoid “all of the above,” trick wording, and all-capital negations.
- Check every quantitative result. Put the correct computation in the correct
  option's rationale. Use `g = 10 m/s²` for AP Physics 1 unless the question states
  another value.
- Write multi-part FRQ stems labeled (a), (b), and (c), with rubric criteria mapped
  to the requested parts. The stem should not already do the work the rubric awards.
- Use a warm, student-facing tone in rationales. Do not use sarcasm.
- Write valid JSON with double quotes, no trailing commas, and escaped backslashes in
  LaTeX strings.
- Check that options do not contain duplicate values or expressions, stems contain
  no answer text or unresolved template placeholders, premises are satisfiable, and
  LaTeX delimiters are balanced.
- Review answer-letter patterns across topics so a student cannot guess a repeated
  sequence.

## Validation

Run the repository's content validator from the workspace root:

```sh
pnpm content:check
```

It validates the course files and question objects against the schemas in
`packages/content/src/schema.ts` and checks content rules, including math syntax.
