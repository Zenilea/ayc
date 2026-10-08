import type { ContentQualityFinding } from './content-quality-config';
import { contentWordTokens } from './content-word-tokens';
import { mcqs } from './mcq-shared';
import { splitMathSegments } from './math-segments';
import type { Question, Stimulus } from './schema';
import { checkStaleReferentQuality } from './stale-referent-rules';

const EXPLANATORY_STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'been',
  'being',
  'by',
  'could',
  'did',
  'do',
  'does',
  'for',
  'from',
  'had',
  'has',
  'have',
  'how',
  'in',
  'is',
  'it',
  'may',
  'might',
  'must',
  'of',
  'on',
  'or',
  'shall',
  'should',
  'that',
  'the',
  'this',
  'to',
  'was',
  'were',
  'what',
  'when',
  'which',
  'who',
  'will',
  'with',
  'would',
]);

function finding(
  rule: ContentQualityFinding['rule'],
  course: string,
  questionId: string,
  message: string,
  advisory = false,
): ContentQualityFinding {
  return { rule, course, questionId, message, advisory };
}

function textFields(question: Question): string[] {
  return question.kind === 'mcq'
    ? [question.stem, ...question.options.map((option) => option.text)]
    : [question.stem];
}

function closingSentence(stem: string): string {
  const prose = splitMathSegments(stem)
    .segments.map((segment) => (segment.kind === 'math' ? ' ' : segment.text))
    .join(' ')
    .trim();
  const lastEnd = Math.max(
    prose.lastIndexOf('.'),
    prose.lastIndexOf('?'),
    prose.lastIndexOf('!'),
  );
  const priorEnd = Math.max(
    prose.lastIndexOf('.', lastEnd - 1),
    prose.lastIndexOf('?', lastEnd - 1),
    prose.lastIndexOf('!', lastEnd - 1),
  );
  return prose
    .slice(priorEnd + 1, lastEnd + 1)
    .replace(/\s+/gu, ' ')
    .trim();
}

function closingRepeatFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const groups = new Map<string, ReturnType<typeof mcqs>>();
  for (const question of mcqs(questions)) {
    const sentence = closingSentence(question.stem);
    const key = sentence.toLowerCase();
    if (key) groups.set(key, [...(groups.get(key) ?? []), question]);
  }
  return [...groups.values()]
    .filter((group) => group.length > 3)
    .flatMap((group) =>
      group.map((question) =>
        finding(
          'closing-repeat',
          course,
          question.id,
          `closing stem sentence occurs in ${group.length} MCQs in this course`,
        ),
      ),
    );
}

function malformedScript(text: string): boolean {
  return splitMathSegments(text).segments.some((segment) => {
    if (segment.kind === 'math') return /[\\^_]+\s*\(/u.test(segment.text);
    return /[\p{L}\p{N})]\s*[\^_]\s*[\p{L}\p{N}(]/u.test(segment.text);
  });
}

function texScriptFindings(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  const findings: ContentQualityFinding[] = [];
  for (const question of questions) {
    const fields = [
      ...textFields(question),
      ...(question.kind === 'mcq'
        ? question.options.map((option) => option.rationale)
        : question.rubric.flatMap((criterion) => [
            criterion.criterion,
            ...(criterion.scoringNotes?.acceptable ?? []),
            ...(criterion.scoringNotes?.unacceptable ?? []),
          ])),
    ];
    if (fields.some(malformedScript)) {
      findings.push(
        finding(
          'tex-paren-script',
          course,
          question.id,
          'write parenthesized exponents with braces inside math and keep exponents inside math',
        ),
      );
    }
  }
  for (const stimulus of stimuli) {
    if ([stimulus.title, stimulus.body].some(malformedScript)) {
      findings.push(
        finding(
          'tex-paren-script',
          course,
          stimulus.id,
          'write parenthesized exponents with braces inside math and keep exponents inside math',
        ),
      );
    }
  }
  return findings;
}

function noteWordCount(note: string): number {
  return splitMathSegments(note).segments.reduce(
    (count, segment) =>
      count +
      (segment.kind === 'math'
        ? 1
        : (segment.text.match(/[\p{L}\p{N}]+/gu) ?? []).length),
    0,
  );
}

function isBareValue(note: string): boolean {
  const prose = splitMathSegments(note)
    .segments.filter((segment) => segment.kind === 'text')
    .map((segment) => segment.text)
    .join(' ')
    .replace(/[\p{P}\s]/gu, '');
  return prose.length === 0 && /\d/u.test(note);
}

function noteSubstanceFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const findings: ContentQualityFinding[] = [];
  for (const question of questions) {
    if (question.kind !== 'frq') continue;
    for (const criterion of question.rubric) {
      if (!criterion.scoringNotes) continue;
      for (const [kind, notes] of Object.entries(criterion.scoringNotes)) {
        for (const note of notes) {
          if (
            noteWordCount(note) >= 4 &&
            !(kind === 'unacceptable' && isBareValue(note))
          )
            continue;
          findings.push(
            finding(
              'note-substance',
              course,
              question.id,
              `${kind} scoring note must use at least four words and cannot be a bare value`,
            ),
          );
        }
      }
    }
  }
  return findings;
}

function criterionPointFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const findings: ContentQualityFinding[] = [];
  for (const question of questions) {
    if (question.kind !== 'frq' || !question.frqType) continue;
    for (const [index, criterion] of question.rubric.entries()) {
      if (
        criterion.points <= 2 &&
        (course !== 'physics-1' || criterion.points === 1)
      )
        continue;
      findings.push(
        finding(
          'lumped-criterion',
          course,
          question.id,
          `typed rubric criterion ${index + 1} is worth ${criterion.points} point${criterion.points === 1 ? '' : 's'}`,
        ),
      );
    }
  }
  return findings;
}

function contentTokens(text: string): Set<string> {
  return new Set(
    contentWordTokens(text)
      .map((token) =>
        token.endsWith('ies')
          ? `${token.slice(0, -3)}y`
          : token.replace(/(?:ing|ed|s)$/u, ''),
      )
      .filter(
        (token) => token.length > 2 && !EXPLANATORY_STOP_WORDS.has(token),
      ),
  );
}

function giveawayFindings(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  const stimulusById = new Map(stimuli.map((item) => [item.id, item]));
  return mcqs(questions).flatMap((question) => {
    const stimulus = question.stimulusId
      ? stimulusById.get(question.stimulusId)
      : undefined;
    const context = contentTokens(
      [question.stem, stimulus?.title, stimulus?.body]
        .filter((text): text is string => Boolean(text))
        .join(' '),
    );
    const overlap = question.options.map(
      (option) =>
        [...contentTokens(option.text)].filter((token) => context.has(token))
          .length,
    );
    const keyIndex = question.options.findIndex(
      (option) => option.key === question.answer,
    );
    const keyOverlap = overlap[keyIndex] ?? 0;
    const bestDistractor = Math.max(
      0,
      ...overlap.filter((_, i) => i !== keyIndex),
    );
    return keyOverlap >= 3 && keyOverlap - bestDistractor >= 2
      ? [
          finding(
            'giveaway',
            course,
            question.id,
            `key repeats ${keyOverlap} stem or stimulus content words; strongest distractor repeats ${bestDistractor}`,
            false,
          ),
        ]
      : [];
  });
}

export function checkStructuralContentQuality(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  return [
    ...checkStaleReferentQuality(course, questions, stimuli),
    ...closingRepeatFindings(course, questions),
    ...texScriptFindings(course, questions, stimuli),
    ...noteSubstanceFindings(course, questions),
    ...criterionPointFindings(course, questions),
    ...giveawayFindings(course, questions, stimuli),
  ];
}
