import type { Question } from '@ayc/content';
import type { FrqGrade } from '../src/lib/grading';

export type NoteAuditDirection = 'acceptable' | 'unacceptable';

export type NoteAuditCase = {
  id: string;
  course: string;
  questionId: string;
  direction: NoteAuditDirection;
  answer: string;
  expectedPoints: number[];
  rows: Array<{
    index: number;
    criterion: string;
    note: string;
    part: string;
  }>;
};

export type NoteAuditOutcome = {
  test: NoteAuditCase;
  awarded: number[] | null;
  error?: string;
};

export type NoteAuditReport = {
  createdAt: string;
  courses: Array<{
    course: string;
    questionCount: number;
    caseCount: number;
    rowCount: number;
    mismatchCount: number;
    errorCount: number;
    skippedQuestionIds: string[];
  }>;
  results: NoteAuditOutcome[];
};

export function buildNoteAuditCases(
  course: string,
  questions: Question[],
  unit?: number,
  limit?: number,
): {
  cases: NoteAuditCase[];
  questionCount: number;
  skippedQuestionIds: string[];
} {
  const frqs = questions.filter(
    (question) =>
      question.kind === 'frq' &&
      (unit === undefined || Number(question.topicId.split('.')[0]) === unit),
  );
  const selected = limit === undefined ? frqs : frqs.slice(0, limit);
  const cases: NoteAuditCase[] = [];
  const skippedQuestionIds: string[] = [];

  for (const question of selected) {
    if (question.kind !== 'frq') continue;
    const notes = question.rubric.map((criterion) => criterion.scoringNotes);
    if (
      notes.some((entry) => !entry?.acceptable[0] || !entry.unacceptable[0])
    ) {
      skippedQuestionIds.push(question.id);
      continue;
    }
    for (const direction of ['acceptable', 'unacceptable'] as const) {
      const rows = question.rubric.map((criterion, index) => {
        const part = /^\(([a-z])\)/i
          .exec(criterion.criterion)?.[1]
          ?.toLowerCase();
        const note = criterion.scoringNotes?.[direction][0];
        if (!note)
          throw new Error(`Missing ${direction} note for ${question.id}.`);
        return {
          index,
          criterion: criterion.criterion,
          note,
          part: part ?? String(index + 1),
        };
      });
      cases.push({
        id: `${question.id}:${direction}`,
        course,
        questionId: question.id,
        direction,
        answer: rows.map((row) => `(${row.part}) ${row.note}`).join('\n'),
        expectedPoints: question.rubric.map((criterion) =>
          direction === 'acceptable' ? criterion.points : 0,
        ),
        rows,
      });
    }
  }
  return { cases, questionCount: selected.length, skippedQuestionIds };
}

export function checkNoteAuditGrade(
  test: NoteAuditCase,
  grade: FrqGrade,
): NoteAuditOutcome {
  return {
    test,
    awarded: grade.criteria.map((criterion) => criterion.awarded),
  };
}

export async function runNoteAuditCases(
  cases: NoteAuditCase[],
  grader: (test: NoteAuditCase) => Promise<FrqGrade>,
  concurrency: number,
): Promise<NoteAuditOutcome[]> {
  const results = new Array<NoteAuditOutcome>(cases.length);
  let next = 0;
  const workers = Array.from(
    { length: Math.min(concurrency, cases.length) },
    async () => {
      while (true) {
        const index = next++;
        const test = cases[index];
        if (!test) return;
        try {
          results[index] = checkNoteAuditGrade(test, await grader(test));
        } catch (firstError) {
          try {
            results[index] = checkNoteAuditGrade(test, await grader(test));
          } catch (secondError) {
            results[index] = {
              test,
              awarded: null,
              error: errorMessage(secondError ?? firstError),
            };
          }
        }
      }
    },
  );
  await Promise.all(workers);
  return results;
}

export function buildNoteAuditReport(
  createdAt: string,
  courses: NoteAuditReport['courses'],
  results: NoteAuditOutcome[],
): NoteAuditReport {
  return { createdAt, courses, results };
}

export function renderNoteAuditMarkdown(report: NoteAuditReport): string {
  const lines = [
    '# Scoring-note audit',
    '',
    `Generated: ${report.createdAt}`,
    '',
    '## Course totals',
    '',
    '| Course | Questions | Cases | Rows | Mismatches | Errors | Skipped |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const course of report.courses) {
    lines.push(
      `| ${course.course} | ${course.questionCount} | ${course.caseCount} | ${course.rowCount} | ${course.mismatchCount} | ${course.errorCount} | ${course.skippedQuestionIds.length} |`,
    );
  }
  lines.push('', '## Mismatched rows', '');
  const mismatches = report.results.flatMap((result) => mismatchedRows(result));
  if (!mismatches.length) lines.push('No mismatched rows.');
  else {
    lines.push(
      '| Item | Row | Criterion | Note | Points awarded |',
      '| --- | ---: | --- | --- | ---: |',
    );
    for (const row of mismatches) {
      lines.push(
        `| ${escapeCell(row.item)} | ${row.row} | ${escapeCell(row.criterion)} | ${escapeCell(row.note)} | ${row.awarded} |`,
      );
    }
  }
  const errors = report.results.filter((result) => result.error);
  if (errors.length) {
    lines.push('', '## Failed grader calls', '');
    for (const result of errors)
      lines.push(`- ${result.test.id}: ${escapeCell(result.error ?? '')}`);
  }
  return `${lines.join('\n')}\n`;
}

function mismatchedRows(result: NoteAuditOutcome) {
  if (!result.awarded) return [];
  return result.test.rows.flatMap((row) => {
    const awarded = result.awarded?.[row.index];
    const expected = result.test.expectedPoints[row.index];
    if (awarded === undefined || awarded === expected) return [];
    return [
      {
        item: result.test.questionId,
        row: row.index + 1,
        criterion: row.criterion,
        note: row.note,
        awarded,
      },
    ];
  });
}

function escapeCell(value: string): string {
  return value.replaceAll('|', '\\|').replaceAll('\n', ' ');
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
