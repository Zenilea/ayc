import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Question, Stimulus } from '@ayc/content';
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

  const mcq = (id: string, stimulusId?: string) =>
    ({
      id,
      kind: 'mcq',
      topicId: '1.1',
      stem: `Stem for ${id}.`,
      ...(stimulusId ? { stimulusId } : {}),
      options: [
        { key: 'A', text: 'First option', rationale: 'First rationale.' },
        { key: 'B', text: 'Second option', rationale: 'Second rationale.' },
        { key: 'C', text: 'Third option', rationale: 'Third rationale.' },
        { key: 'D', text: 'Fourth option', rationale: 'Fourth rationale.' },
      ],
      answer: 'B',
    }) as Extract<Question, { kind: 'mcq' }>;
  const stimulus = {
    id: 'stim-1',
    title: 'Enzyme assay',
    body: 'Rate rises with substrate until saturation.',
  } as Stimulus;
  const render = (questions: Extract<Question, { kind: 'mcq' }>[]) =>
    renderToStaticMarkup(
      <MockExamQuestionReview
        questionIds={questions.map((question) => question.id)}
        examId="exam-id"
        answers={{}}
        byId={new Map(questions.map((question) => [question.id, question]))}
        stimuli={[stimulus]}
      />,
    );
  const occurrences = (html: string, text: string) =>
    html.split(text).length - 1;

  it('renders a linked stimulus exactly once for a single linked question', () => {
    const html = render([mcq('linked', 'stim-1')]);

    expect(occurrences(html, stimulus.body)).toBe(1);
    expect(occurrences(html, stimulus.title)).toBe(1);
    expect(html).not.toContain('<details');
  });

  it('shows a shared stimulus in full once and collapsed for later linked questions', () => {
    const html = render([mcq('first', 'stim-1'), mcq('second', 'stim-1')]);

    expect(occurrences(html, 'Question stimulus for question 1')).toBe(1);
    expect(occurrences(html, 'Question stimulus for question 2')).toBe(1);
    expect(occurrences(html, '<details')).toBe(1);
    expect(html).toContain('shares a stimulus with Question 1');
    expect(html.indexOf('<details')).toBeGreaterThan(
      html.indexOf('Stem for first.'),
    );
  });

  it('renders no stimulus block for an unlinked question', () => {
    const html = render([mcq('unlinked')]);

    expect(html).not.toContain(stimulus.body);
    expect(html).not.toContain(stimulus.title);
    expect(html).not.toContain('Question stimulus for');
    expect(html).not.toContain('<details');
  });
});
