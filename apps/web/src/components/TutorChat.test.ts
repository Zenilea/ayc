import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TutorChat } from './TutorChat';

describe('TutorChat', () => {
  it('does not show answer guidance when no practice question is pending', () => {
    const markup = renderToStaticMarkup(
      createElement(TutorChat, {
        course: 'biology',
        topicId: '1.1',
        topicTitle: 'Structure of Water',
      }),
    );

    expect(markup).not.toContain('Pick an answer first.');
  });
});
