import type { ContentQualityFinding } from './content-quality-config';
import { contentWordTokens } from './content-word-tokens';
import type { Question, Stimulus } from './schema';

const GENDERED_REFERENTS = new Set([
  'he',
  'her',
  'hers',
  'herself',
  'him',
  'himself',
  'his',
  'she',
]);
const PERSON_ROLES = [
  'adult',
  'athlete',
  'baby',
  'boy',
  'child',
  'cyclist',
  'daughter',
  'doctor',
  'driver',
  'father',
  'girl',
  'grandfather',
  'grandmother',
  'grandparent',
  'instructor',
  'man',
  'mother',
  'nurse',
  'parent',
  'participant',
  'patient',
  'researcher',
  'rider',
  'scientist',
  'skateboarder',
  'son',
  'sister',
  'student',
  'teacher',
  'volunteer',
  'wife',
  'woman',
  'worker',
];
const NONPERSON_ROLE_COMPOUNDS = new Map([
  ['daughter', new Set(['cell', 'cells'])],
  ['mother', new Set(['cell', 'cells'])],
  ['parent', new Set(['cell', 'cells'])],
  ['sister', new Set(['cell', 'cells', 'chromatid', 'chromatids'])],
]);
const IRREGULAR_ROLE_PLURALS = new Map([
  ['child', 'children'],
  ['man', 'men'],
  ['woman', 'women'],
]);
const ROLE_PHRASE_DETERMINERS = new Set([
  'her',
  'his',
  'its',
  'that',
  'the',
  'their',
  'these',
  'this',
  'those',
]);
const GENDERED_ROLE_PRONOUNS = {
  male: new Set(['he', 'him', 'his', 'himself']),
  female: new Set(['her', 'hers', 'herself', 'she']),
} as const;
const GENDERED_PERSON_ROLES = {
  male: new Set(['boy', 'father', 'grandfather', 'man', 'son']),
  female: new Set([
    'daughter',
    'girl',
    'grandmother',
    'mother',
    'sister',
    'wife',
    'woman',
  ]),
} as const;
const SENTENCE_STARTERS = new Set([
  'a',
  'after',
  'although',
  'before',
  'consider',
  'during',
  'each',
  'every',
  'four',
  'from',
  'in',
  'it',
  'later',
  'meanwhile',
  'next',
  'one',
  'once',
  'researchers',
  'students',
  'the',
  'then',
  'these',
  'this',
  'those',
  'three',
  'two',
  'when',
  'where',
  'which',
  'while',
  'who',
  'why',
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

function roleForToken(token: string): string | undefined {
  if (token === 'investigator' || token === 'investigators')
    return 'researcher';
  return PERSON_ROLES.find((candidate) => {
    const plural = IRREGULAR_ROLE_PLURALS.get(candidate) ?? `${candidate}s`;
    return token === candidate || token === plural;
  });
}

function personPhrases(text: string): Set<string> {
  const roles = new Set<string>();
  for (const sentence of text.split(/[.!?;:]/u)) {
    const words = contentWordTokens(sentence);
    for (let index = 0; index < words.length; index++) {
      const token = words[index];
      const role = token ? roleForToken(token) : undefined;
      if (!role) continue;
      const following = words[index + 1] ?? '';
      if (NONPERSON_ROLE_COMPOUNDS.get(role)?.has(following)) continue;
      const precedingWords = words.slice(Math.max(0, index - 3), index);
      if (precedingWords.some((word) => ROLE_PHRASE_DETERMINERS.has(word))) {
        roles.add(role);
      }
    }
  }
  return roles;
}

function staleTokens(
  text: string,
  context: Set<string>,
  hasNamedActor: boolean,
): string[] {
  const tokens = contentWordTokens(text);
  const contextRoles = new Set(
    [...context]
      .map(roleForToken)
      .filter((role): role is string => Boolean(role)),
  );
  if (context.has('infant')) contextRoles.add('child');
  const stalePronouns = tokens.filter((token) => {
    if (!GENDERED_REFERENTS.has(token) || context.has(token)) return false;
    if (hasNamedActor) return false;
    const gender = Object.entries(GENDERED_ROLE_PRONOUNS).find(([, pronouns]) =>
      pronouns.has(token),
    )?.[0] as keyof typeof GENDERED_ROLE_PRONOUNS | undefined;
    return (
      !gender ||
      (![...context].some((contextToken) =>
        GENDERED_ROLE_PRONOUNS[gender].has(contextToken),
      ) &&
        ![...GENDERED_PERSON_ROLES[gender]].some((role) =>
          contextRoles.has(role),
        ))
    );
  });
  const staleRoles = [...personPhrases(text)].filter(
    (role) => !contextRoles.has(role),
  );
  return [...stalePronouns, ...staleRoles];
}

function containsNamedActor(texts: string[]): boolean {
  // Internal capitalized names ground a person without guessing their gender.
  return texts.some((text) => {
    for (const match of text.matchAll(/\b([A-Z][a-z]{2,})\b/gu)) {
      const name = match[1];
      const index = match.index ?? 0;
      if (!name || SENTENCE_STARTERS.has(name.toLowerCase())) continue;
      if (text.slice(0, index).trim()) return true;
    }
    return false;
  });
}

export function checkStaleReferentQuality(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  const stimulusById = new Map(stimuli.map((item) => [item.id, item]));
  const findings: ContentQualityFinding[] = [];
  for (const question of questions) {
    const stimulus =
      question.kind === 'mcq' && question.stimulusId
        ? stimulusById.get(question.stimulusId)
        : undefined;
    const contextFields = [
      ...textFields(question),
      stimulus?.title,
      stimulus?.body,
    ].filter((text): text is string => Boolean(text));
    const contextText = contextFields.join(' ');
    const context = new Set(contentWordTokens(contextText));
    const hasNamedActor = containsNamedActor(contextFields);
    const explanations =
      question.kind === 'mcq'
        ? question.options.map((option) => option.rationale)
        : question.rubric.flatMap((criterion) => [
            ...(criterion.scoringNotes?.acceptable ?? []),
            ...(criterion.scoringNotes?.unacceptable ?? []),
          ]);
    for (const token of new Set(
      explanations.flatMap((text) => staleTokens(text, context, hasNamedActor)),
    )) {
      findings.push(
        finding(
          'stale-referent',
          course,
          question.id,
          `explanation refers to "${token}" absent from the item context`,
        ),
      );
    }
  }
  return findings;
}
