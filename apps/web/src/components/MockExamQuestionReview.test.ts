import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Question } from '@ayc/content';
import { MockExamQuestionReview } from './MockExamQuestionReview';

describe('MockExamQuestionReview', () => {
  it('shows a shared stimulus with its first question and offers a disclosure later', () => {
    const first: Question = {
      id: 'biology-1.1-q01',
      topicId: '1.1',
      kind: 'mcq',
      stem: 'Which result is supported?',
      options: [
        { key: 'A', text: 'One', rationale: 'No.' },
        { key: 'B', text: 'Two', rationale: 'Yes.' },
      ],
      answer: 'B',
      difficulty: 1,
      source: 'generated',
      stimulusId: 'biology-s01',
    };
    const second: Question = {
      ...first,
      id: 'biology-1.1-q02',
      stem: 'Which comparison is supported?',
    };
    const markup = renderToStaticMarkup(
      createElement(MockExamQuestionReview, {
        questionIds: [first.id, second.id],
        examId: 'exam',
        answers: {},
        byId: new Map([
          [first.id, first],
          [second.id, second],
        ]),
        stimuli: [
          {
            id: 'biology-s01',
            title: 'Trial results',
            body: '| Trial | Result |',
            note: 'Fictional study written for practice.',
          },
        ],
      }),
    );

    expect(markup).toContain('Question stimulus');
    expect(markup).toContain(
      'This question shares a stimulus with Question 1. Show it again',
    );
    expect(markup).toContain('Fictional study written for practice.');
    expect(markup).toContain('<details');
  });
});
