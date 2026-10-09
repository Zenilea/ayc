<task>
Workstream Qcalc-c (round 7), course calculus-bc. You own the topic files of unit 8 only (8.*.json). Do not edit stimuli.json or other units.
- Scoring notes: 81% of Calculus BC unacceptable notes have the shape "I <verb> ...; the correct ..." (R7-M3). Rewrite every scoring note (acceptable and unacceptable) of every FRQ in your units as the student's written work: a worked line, an equation, a sentence with units. Unacceptable notes show only the flawed work and its wrong result, never the correction or a reason. Verify every number with python3.
- R7-M2: rewrite every remaining "This choice ..." rationale in your units (count them first with grep) so each names the exact slip that produces that distractor value and states the value, checked with python3. Then read every MCQ rationale in your units once and fix any that is generic or numerically wrong.
- calculus-bc-8.5-q01: the half region is 18 (option B), so the B and D rationales are wrong; recompute and fix. calculus-bc-8.1-q05 A: skipping the division gives 32/3, not 4/3; fix. calculus-bc-8.4-q19: notes say "sq units" when the stem asks for square metres.
</task>
<acceptance>content:check on calculus-bc has no findings in unit 8; report counts before and after and the python3 checks for 8.5-q01 and 8.1-q05.</acceptance>
