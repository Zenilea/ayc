<task>
Workstream Qcalc-b (round 7), course calculus-bc. You own the topic files of units 6-7 only (6.*.json, 7.*.json). Do not edit stimuli.json or other units.
- Scoring notes: 81% of Calculus BC unacceptable notes have the shape "I <verb> ...; the correct ..." (R7-M3). Rewrite every scoring note (acceptable and unacceptable) of every FRQ in your units as the student's written work: a worked line, an equation, a sentence with units. Unacceptable notes show only the flawed work and its wrong result, never the correction or a reason. Verify every number with python3.
- R7-M2: rewrite every remaining "This choice ..." rationale in your units (count them first with grep) so each names the exact slip that produces that distractor value and states the value, checked with python3. Then read every MCQ rationale in your units once and fix any that is generic or numerically wrong.
- calculus-bc-6.1-q01: the stem never states that time is in hours; fix the stem so every unit used in the answer is defined.
</task>
<acceptance>content:check on calculus-bc has no findings in units 6-7; report counts before and after ("This choice", first-person notes, correction language).</acceptance>
