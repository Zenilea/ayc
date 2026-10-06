import { describe, expect, it, vi } from 'vitest';
import type { Question } from '@ayc/content';
import {
  buildNoteAuditCases,
  buildNoteAuditReport,
  renderNoteAuditMarkdown,
  runNoteAuditCases,
} from '../../../scripts/note-audit-core';

const question: Question = {
  id: 'biology-1.1-q01',
  topicId: '1.1',
  kind: 'frq',
  stem: 'Answer (a) and (b).',
  rubric: [
    {
      points: 2,
      criterion: '(a) Identifies the mechanism.',
      scoringNotes: {
        acceptable: ['The enzyme lowers activation energy.'],
        unacceptable: ['The enzyme raises activation energy.'],
      },
    },
    {
      points: 1,
      criterion: '(b) Names the result.',
      scoringNotes: {
        acceptable: ['The reaction proceeds faster.'],
        unacceptable: ['The reaction proceeds more slowly.'],
      },
    },
  ],
  difficulty: 1,
  source: 'generated',
};

describe('scoring-note audit', () => {
  it('assembles both note sets into part-labelled answers with expectations', () => {
    const built = buildNoteAuditCases('biology', [question]);
    expect(built.questionCount).toBe(1);
    expect(built.skippedQuestionIds).toEqual([]);
    expect(built.cases).toHaveLength(2);
    expect(built.cases[0]).toMatchObject({
      direction: 'acceptable',
      answer:
        '(a) The enzyme lowers activation energy.\n(b) The reaction proceeds faster.',
      expectedPoints: [2, 1],
    });
    expect(built.cases[1]).toMatchObject({
      direction: 'unacceptable',
      expectedPoints: [0, 0],
    });
  });

  it('uses a fake grader, retries failures once, and retains row mismatches', async () => {
    const cases = buildNoteAuditCases('biology', [question]).cases;
    const grader = vi.fn(async (test: (typeof cases)[number]) => {
      if (test.direction === 'acceptable' && grader.mock.calls.length === 1)
        throw new Error('temporary provider failure');
      return {
        criteria:
          test.direction === 'acceptable'
            ? [
                { awarded: 2, max: 2, feedback: '' },
                { awarded: 0, max: 1, feedback: '' },
              ]
            : [
                { awarded: 0, max: 2, feedback: '' },
                { awarded: 0, max: 1, feedback: '' },
              ],
        total: 2,
        max: 3,
        summary: '',
        model: 'fake',
      };
    });
    const results = await runNoteAuditCases(cases, grader, 1);
    expect(grader).toHaveBeenCalledTimes(3);
    expect(results[0]?.awarded).toEqual([2, 0]);
    expect(results[1]?.awarded).toEqual([0, 0]);

    const report = buildNoteAuditReport(
      '2026-10-06T00:00:00.000Z',
      [
        {
          course: 'biology',
          questionCount: 1,
          caseCount: 2,
          rowCount: 4,
          mismatchCount: 1,
          errorCount: 0,
          skippedQuestionIds: [],
        },
      ],
      results,
    );
    expect(renderNoteAuditMarkdown(report)).toContain(
      '| biology-1.1-q01 | 2 | (b) Names the result. | The reaction proceeds faster. | 0 |',
    );
    expect(renderNoteAuditMarkdown(report)).toContain(
      '| biology | 1 | 2 | 4 | 1 | 0 | 0 |',
    );
  });

  it('records a second grader failure and continues with later cases', async () => {
    const cases = buildNoteAuditCases('biology', [question]).cases;
    const grader = vi.fn(async (test: (typeof cases)[number]) => {
      if (test.direction === 'acceptable')
        throw new Error('provider unavailable');
      return {
        criteria: [
          { awarded: 0, max: 2, feedback: '' },
          { awarded: 0, max: 1, feedback: '' },
        ],
        total: 0,
        max: 3,
        summary: '',
        model: 'fake',
      };
    });
    const results = await runNoteAuditCases(cases, grader, 1);
    expect(grader).toHaveBeenCalledTimes(3);
    expect(results[0]).toMatchObject({
      awarded: null,
      error: 'provider unavailable',
    });
    expect(results[1]?.awarded).toEqual([0, 0]);
  });

  it('filters by unit, applies the limit, and skips incomplete note rows', () => {
    const incomplete: Question = {
      ...question,
      id: 'biology-2.1-q01',
      topicId: '2.1',
      rubric: [{ points: 1, criterion: 'No notes.' }],
    };
    const built = buildNoteAuditCases('biology', [question, incomplete], 2);
    expect(built.questionCount).toBe(1);
    expect(built.cases).toEqual([]);
    expect(built.skippedQuestionIds).toEqual(['biology-2.1-q01']);
  });
});
