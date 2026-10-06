import { describe, expect, it } from 'vitest';
import { flashcardKeyboardAction } from './FlashcardStudy';

const key = (values: Partial<Parameters<typeof flashcardKeyboardAction>[0]>) =>
  ({
    code: '',
    key: '',
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...values,
  }) as Parameters<typeof flashcardKeyboardAction>[0];

describe('flashcard keyboard handling', () => {
  it('flips with Space, then rates with 1 and 2', () => {
    expect(flashcardKeyboardAction(key({ code: 'Space' }), false)).toBe('flip');
    expect(flashcardKeyboardAction(key({ key: '1' }), true)).toBe('again');
    expect(flashcardKeyboardAction(key({ key: '2' }), true)).toBe('good');
  });

  it('ignores modified keys, editable fields, and rating before reveal', () => {
    expect(
      flashcardKeyboardAction(key({ key: '2', ctrlKey: true }), true),
    ).toBe(null);
    expect(
      flashcardKeyboardAction(
        key({ code: 'Space', targetTagName: 'INPUT' }),
        false,
      ),
    ).toBeNull();
    expect(flashcardKeyboardAction(key({ key: '1' }), false)).toBeNull();
  });
});
