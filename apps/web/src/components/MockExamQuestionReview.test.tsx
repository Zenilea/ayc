import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Question } from '@ayc/content';
import { MockExamQuestionReview } from './MockExamQuestionReview';
import { mockExamOptions } from '@/lib/mock-exam';

describe('MockExamQuestionReview', () => {
  it('pairs every option text and rationale with the submitted and correct choices', () => {
    const question = {
      id: 'review-item',
      kind: 'mcq',
      topicId: '1.1',
      stem: 'Choose an option.',
      options: [
        { key: 'A', text: 'First option', rationale: 'First rationale.' },
        { key: 'B', text: 'Second option', rationale: 'Second rationale.' },
        { key: 'C', text: 'Third option', rationale: 'Third rationale.' },
        { key: 'D', text: 'Fourth option', rationale: 'Fourth rationale.' },
      ],
      answer: 'B',
    } as Extract<Question, { kind: 'mcq' }>;
    const options = mockExamOptions(question, 'exam-id');
    const html = renderToStaticMarkup(
      <MockExamQuestionReview
        questionIds={[question.id]}
        examId="exam-id"
        answers={{ [question.id]: 'A' }}
        byId={new Map([[question.id, question]])}
        stimuli={[]}
      />,
    );

    for (const option of options) {
      expect(html).toContain(option.text);
      expect(html).toContain(option.rationale);
    }
    const submitted = options.find((option) => option.key === 'A');
    const answer = options.find((option) => option.key === 'B');
    expect(submitted).toBeDefined();
    expect(answer).toBeDefined();
    if (!submitted || !answer) return;
    expect(html.indexOf(submitted.text)).toBeLessThan(
      html.indexOf('Your answer.'),
    );
    expect(html.indexOf('Your answer.')).toBeLessThan(
      html.indexOf(submitted.rationale),
    );
    expect(html.indexOf(answer.text)).toBeLessThan(
      html.indexOf('Correct answer.'),
    );
    expect(html.indexOf('Correct answer.')).toBeLessThan(
      html.indexOf(answer.rationale),
    );
  });
});
