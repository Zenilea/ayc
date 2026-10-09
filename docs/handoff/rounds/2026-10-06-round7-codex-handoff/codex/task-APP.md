<task>
Workstream APP (round 7).
- R7-m4: apps/web/src/lib/grading/index.ts mockGrade (the dev stub around lines 140-162). Its summary always says "Add the rubric ideas your answer has not covered yet" even at full credit, and every row gets the same two feedback strings. Make the summary agree with the result (full credit, partial credit naming how many rubric points were earned, and no credit) and make each row's feedback name that row's criterion. Keep it a small deterministic stub. Unit tests for full, partial and zero credit.
- R7-m6: wrap every code line over 120 characters in tracked non-test .ts/.tsx/.mjs/.js files outside packages/content/src and packages/content/questions: apps/web/scripts/grader-eval.ts:101, bin/ayc.mjs:383, packages/content/bin/promote.ts:83, and any others the awk command below finds. Do not change behaviour.
  Measure: awk 'length>120{print FILENAME":"FNR}' $(git ls-files '*.ts' '*.tsx' '*.mjs' '*.js' | grep -v -e test -e spec -e questions/ -e packages/content/src/)
</task>

<scope>
Own: apps/web/src/lib/grading/**, apps/web/scripts/**, bin/ayc.mjs, packages/content/bin/promote.ts and their tests. Do not edit question content, packages/content/src, CHANGELOG.md or docs/decisions.md.
</scope>

<acceptance_criteria>
- mockGrade: summary text matches the score in all three cases; feedback differs per row and mentions the row's criterion; tests prove both.
- The awk command above prints nothing.
- All verification commands pass.
</acceptance_criteria>
