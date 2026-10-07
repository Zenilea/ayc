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
    const third: Question = {
      ...first,
      id: 'biology-1.1-q03',
      stem: 'Which pattern is supported?',
    };
    const reviewProps = {
      questionIds: [first.id, second.id, third.id],
      examId: 'exam',
      answers: {},
      byId: new Map([
        [first.id, first],
        [second.id, second],
        [third.id, third],
      ]),
      stimuli: [
        {
          id: 'biology-s01',
          title: 'Trial results',
          body: '| Trial | Result |',
          note: 'Fictional study written for practice.',
        },
      ],
    };
    const markup = renderToStaticMarkup(
      createElement(MockExamQuestionReview, reviewProps),
    );
    const disclosures = [
      ...markup.matchAll(/<details[\s\S]*?<\/details>/g),
    ].map(([disclosure]) => disclosure);
    const beforeDisclosure = markup.slice(0, markup.indexOf('<details'));

    expect(
      beforeDisclosure.match(/Fictional study written for practice\./g),
    ).toHaveLength(1);
    expect(beforeDisclosure.match(/Trial results/g)).toHaveLength(1);
    expect(disclosures).toHaveLength(2);
    for (const disclosure of disclosures) {
      expect(disclosure).toContain('Fictional study written for practice.');
      expect(disclosure).toContain('Trial results');
    }
    expect(
      markup.match(/This question shares a stimulus with Question 1\./g),
    ).toHaveLength(2);
    expect(markup).toContain('Show it again');

    const repeatedReviews = renderToStaticMarkup(
      createElement(
        'main',
        null,
        createElement(MockExamQuestionReview, reviewProps),
        createElement(MockExamQuestionReview, reviewProps),
      ),
    );
    const stimulusIds = [
      ...repeatedReviews.matchAll(/id="(stimulus-[^"]*biology-s01)"/g),
    ].map(([, id]) => id);
    expect(stimulusIds).toHaveLength(2);
    expect(new Set(stimulusIds).size).toBe(2);
  });
});
