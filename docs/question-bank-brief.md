# AYC question-bank brief (read fully before writing)

Input: topic YAML files at /tmp/ayc-scratch/content/<course>/units/<n>/topics/<id>.yaml (fields: id, title, objectives, keyIdeas).
Output: ONE file per topic at /tmp/ayc-scratch/questions/<course>/<id>.json containing a JSON ARRAY of question objects. Create the directory if missing.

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

Self-check before finishing: run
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
