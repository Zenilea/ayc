## Completed

- **R7-M2 fixed** in physics-1 unit 8. Option D now uses the \(8.0\times10^3\) Pa result from squaring the speed difference; its rationale contrasts that with Bernoulli’s \(1.6\times10^4\) Pa result. The answer key is unchanged.
- Rewrote all **39 acceptable and 39 unacceptable FRQ notes** in unit 8. The unacceptable examples contain only flawed work or answers.
- Reviewed unit 8 MCQ rationales and corrected a malformed pressure exponent and several generic calculation explanations.

Note counts stayed at **216 acceptable and 216 unacceptable** across units 4–8. Unit 8 accounts for 39 of each.

## Verification

- `node --import tsx bin/content-check.ts` from `packages/content`: **PASS**, zero physics-1 findings.
- Python arithmetic assertions: **PASS**, 19 checks covering rewritten unit 8 examples and R7-M2.
- Scoped Prettier check: **PASS**, all four unit 8 files formatted.
- `git diff --check`: **PASS**.
- `git status --short`: **clean**.

## Still open

Units **4–7** remain unfinished: their FRQ notes were not rewritten, and their MCQ rationales were not audited. I stopped that work after finding my bulk edits left some unacceptable examples as fragments, and removed those unfinished edits rather than committing them. The Python checks also do not cover every numeric claim in unit 8.

## Commit

`92168603fa76e904d72424e99a23128bd703f78c` — `fix(content): revise physics unit 8 scoring notes`

Changed files: [8.1.json](/Users/<owner>/Projects/ayc-wt/r7-Qphys-b/packages/content/questions/physics-1/8.1.json), [8.2.json](/Users/<owner>/Projects/ayc-wt/r7-Qphys-b/packages/content/questions/physics-1/8.2.json), [8.3.json](/Users/<owner>/Projects/ayc-wt/r7-Qphys-b/packages/content/questions/physics-1/8.3.json), [8.4.json](/Users/<owner>/Projects/ayc-wt/r7-Qphys-b/packages/content/questions/physics-1/8.4.json).