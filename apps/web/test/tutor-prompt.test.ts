import { describe, expect, it } from 'vitest';
import { systemPrompt } from '../src/lib/tutor/prompt';

describe('tutor MCQ instructions', () => {
  it.each(['quiz', 'walkthrough'] as const)(
    'requires server-side answer checks in %s mode',
    (mode) => {
      const prompt = systemPrompt({ mode, context: '' });

      expect(prompt).toContain(
        'When a student answers a practice MCQ, call check_answer with its question id ' +
          'and their stated letter before judging it.',
      );
      expect(prompt).toContain('Use the tool’s key and rationale.');
      expect(prompt).toContain('If unclear, ask; never guess.');
    },
  );
});
