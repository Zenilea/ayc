# AYC question-bank brief (read fully before writing)

> **Status: completed 2026-10-01.** All four banks are generated, verified and
> merged into `main`. The scratch paths below are historical and no longer exist;
> use the real ones for any follow-up work.
>
> Input: topic YAML at `<repo>/packages/content/courses/<course>/units/<n>/topics/<id>.yaml`
> (fields: id, title, objectives, keyIdeas).
> Output: ONE file per topic at `<repo>/packages/content/questions/<course>/<id>.json`
> containing a JSON ARRAY of question objects.

<!-- historical scratch paths, retained for provenance:
Input: /tmp/ayc-scratch/content/<course>/units/<n>/topics/<id>.yaml
Output: /tmp/ayc-scratch/questions/<course>/<id>.json
-->

Question object schema (all fields exactly as named):
{
  "id": "<course>-<id>-q<nn>",          e.g. "psychology-1.2-q01"
  "topicId": "<id>",                      e.g. "1.2"
  "kind": "mcq" | "frq",
  "stem": string,                         the question text; LaTeX between $...$ is allowed for math/physics
  "options": [ {"key":"A","text":..., "rationale":...}, ... ]   MCQ only, exactly 4 options A–D; rationale for EVERY option says why it is right or wrong in one sentence
  "answer": "A"|"B"|"C"|"D",              MCQ only
  "rubric": [ {"points": 1, "criterion": "..."}, ... ]           FRQ only, 3–5 criteria, each worth 1–2 points, College-Board-style (what a response must do to earn the point)
  "difficulty": 1 | 2 | 3,
  "source": "generated"
}

Per topic: 8 MCQ (difficulty mix 3×1, 3×2, 2×3) + 2 FRQ (one difficulty 2, one difficulty 3). Ids q01–q08 for MCQ, q09–q10 for FRQ.

Quality rules:
- Each question targets one of the topic's objectives or key ideas; cover all objectives across the set. Stay inside the topic.
- AP exam style: scenario-based stems where natural, one unambiguous correct answer, plausible distractors built from real misconceptions, no "all of the above", no trick wording, no negations in capitals.
- Write ORIGINAL questions. Never reproduce College Board released questions, Khan Academy items, or textbook problems. Do not reference figures, graphs, or tables that are not described in words.
- Numbers in quantitative items must work out; show the correct computation inside the correct option's rationale. Use g = 10 m/s² for AP Physics 1 unless stated.
- FRQ stems should be multi-part (a), (b), (c) with the rubric points mapping to the parts.
- Student-facing, encouraging tone in rationales ("Not quite: …" is fine), no sarcasm.
- Output must be valid JSON (double quotes, no trailing commas, escape backslashes in LaTeX as \\).

Self-check before finishing: run the repo's own schema check, which validates
every question against the Zod `QuestionSchema`:

  cd <repo>/packages/content && ./node_modules/.bin/tsx bin/content-check.ts

It should report the expected course, unit, topic and question counts. The
equivalent ad-hoc script used during the original build is retained in the
commented block below.

<!--
  /tmp/ayc-scratch/venv/bin/python - <<'PY'
  import json,glob,sys
  bad=0
  for f in glob.glob('/tmp/ayc-scratch/questions/COURSE/*.json'):
      try:
          qs=json.load(open(f))
      except Exception as e:
          print('INVALID JSON',f,e); bad+=1; continue
      mcq=[q for q in qs if q['kind']=='mcq']; frq=[q for q in qs if q['kind']=='frq']
      if len(mcq)!=8 or len(frq)!=2: print('COUNT',f,len(mcq),len(frq)); bad+=1
      for q in mcq:
          if len(q.get('options',[]))!=4 or q.get('answer') not in 'ABCD' or any(not o.get('rationale') for o in q['options']): print('MCQ',f,q['id']); bad+=1
      for q in frq:
          if not 3<=len(q.get('rubric',[]))<=5: print('FRQ',f,q['id']); bad+=1
  print('files',len(glob.glob('/tmp/ayc-scratch/questions/COURSE/*.json')),'bad',bad)
  PY
(replace COURSE with your course slug) and fix anything it flags.

## Extra checks added during verification

These were not in the original brief but every one caught real defects. Apply them
to any future bank:

- **No two options may be the same value or expression.** An MCQ where two options
  are equal is unanswerable.
- **The answer-key sequence must not repeat across topics.** Per-topic letter
  balance is not enough: a course where most topics share one sequence can be
  scored by guessing position. Reduce each sequence to its first-appearance shape
  and require no cluster above a handful of topics.
- **No contentless scaffold stems**, and a stem must never contain the keyed
  option's own text, its method, or its final value.
- **FRQ stems set up a situation; they never perform the work a rubric rewards.**
- **No unresolved template placeholders** such as `{c+1}` or `x=n` in student-facing text.
- **Every stem's premises must be satisfiable.** Check that stated derivative signs
  are mutually consistent, and that described geometry fits the interval it is
  placed on.
- **LaTeX spans must balance.** Every `$` must have a partner or the renderer will
  swallow the rest of the sentence. Beware currency amounts (`$4.50`) when checking.
