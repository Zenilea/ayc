import type { Question, Topic } from './schema';

export type LongestCorrectOptionShare = {
  longestCorrect: number;
  multipleChoice: number;
  share: number;
};

/** Measures how often the keyed answer is uniquely longer than every distractor. */
export function longestCorrectOptionShare(
  questions: Question[],
): LongestCorrectOptionShare {
  const multipleChoice = questions.filter(
    (question) => question.kind === 'mcq',
  );
  const longestCorrect = multipleChoice.filter((question) => {
    const options = question.options;
    const correct = options.find((option) => option.key === question.answer);
    return (
      correct !== undefined &&
      options.every(
        (option) =>
          option === correct || option.text.length < correct.text.length,
      )
    );
  }).length;
  return {
    longestCorrect,
    multipleChoice: multipleChoice.length,
    share: multipleChoice.length ? longestCorrect / multipleChoice.length : 0,
  };
}

export type MultipleChoiceStyleFinding = {
  questionId: string;
  optionKey?: string;
  rule:
    | 'rationale-prefix'
    | 'rationale-lowercase'
    | 'option-capitalization'
    | 'option-punctuation';
};

export type MultipleChoiceStyleReport = {
  multipleChoice: number;
  rationalePrefixFailures: number;
  rationaleLowercaseStarts: number;
  mixedCapitalization: number;
  mixedTerminalPunctuation: number;
  findings: MultipleChoiceStyleFinding[];
};

function isAllowedRationaleStart(text: string): boolean {
  if (text.startsWith('$')) return true;
  const characters = Array.from(text);
  const first = characters[0];
  if (!first || !/^\p{Ll}$/u.test(first)) return true;

  const word = text.match(/^\p{L}+/u)?.[0] ?? '';
  const internalCapital = Array.from(word).some(
    (character, index) => index > 0 && /^\p{Lu}$/u.test(character),
  );
  const singleVariable =
    characters.length > 1 && !/^\p{L}$/u.test(characters[1]!);
  return internalCapital || singleVariable;
}

function isCapitalizedOrLowercase(
  text: string,
): 'capitalized' | 'lowercase' | null {
  const firstLetter = text.match(/\p{L}/u)?.[0];
  if (!firstLetter) return null;
  if (/^\p{Lu}$/u.test(firstLetter)) return 'capitalized';
  if (/^\p{Ll}$/u.test(firstLetter)) return 'lowercase';
  return null;
}

/** Enforces consistent answer feedback and parallel option presentation in MCQs. */
export function checkMultipleChoiceStyle(
  questions: Question[],
): MultipleChoiceStyleReport {
  const multipleChoice = questions.filter(
    (question) => question.kind === 'mcq',
  );
  const findings: MultipleChoiceStyleFinding[] = [];
  let rationalePrefixFailures = 0;
  let rationaleLowercaseStarts = 0;
  let mixedCapitalization = 0;
  let mixedTerminalPunctuation = 0;

  for (const question of multipleChoice) {
    const options = question.options;
    for (const option of options) {
      const expectedPrefix =
        option.key === question.answer ? 'Correct: ' : 'Not quite: ';
      if (!option.rationale.startsWith(expectedPrefix)) {
        rationalePrefixFailures++;
        findings.push({
          questionId: question.id,
          optionKey: option.key,
          rule: 'rationale-prefix',
        });
        continue;
      }
      if (
        isAllowedRationaleStart(option.rationale.slice(expectedPrefix.length))
      )
        continue;
      rationaleLowercaseStarts++;
      findings.push({
        questionId: question.id,
        optionKey: option.key,
        rule: 'rationale-lowercase',
      });
    }

    const proseOptions = options.filter(
      (option) => !option.text.trimStart().startsWith('$'),
    );
    const cases = new Set(
      proseOptions
        .map((option) => isCapitalizedOrLowercase(option.text))
        .filter((value) => value !== null),
    );
    if (cases.size > 1) {
      mixedCapitalization++;
      findings.push({
        questionId: question.id,
        rule: 'option-capitalization',
      });
    }

    const punctuation = new Set(
      proseOptions.map((option) => /[.!?]$/.test(option.text.trimEnd())),
    );
    if (punctuation.size > 1) {
      mixedTerminalPunctuation++;
      findings.push({
        questionId: question.id,
        rule: 'option-punctuation',
      });
    }
  }

  return {
    multipleChoice: multipleChoice.length,
    rationalePrefixFailures,
    rationaleLowercaseStarts,
    mixedCapitalization,
    mixedTerminalPunctuation,
    findings,
  };
}

/** Checks the course-wide part of the flashcard ID contract after topic parsing. */
export function assertUniqueFlashcardIds(topics: Topic[]): void {
  const ids = new Set<string>();
  for (const topic of topics)
    for (const card of topic.flashcards ?? []) {
      if (!card.id.startsWith(`${topic.id}-`))
        throw new Error(
          `Flashcard id ${card.id} must start with topic ${topic.id}`,
        );
      if (ids.has(card.id))
        throw new Error(`Duplicate flashcard id ${card.id}`);
      ids.add(card.id);
    }
}
