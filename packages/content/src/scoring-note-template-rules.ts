import type { ContentQualityFinding } from './content-quality-config';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import { isRealContentWord, realContentWords } from './content-real-words';
import { stripContextTokens } from './linked-stem-quality-rules';
import type { Question, Stimulus } from './schema';
import { checkScoringNoteIntegrity } from './scoring-note-integrity-rules';

type Note = {
  question: Extract<Question, { kind: 'frq' }>;
  criterion: string;
  text: string;
  kind: 'acceptable' | 'unacceptable';
};

const NOTE_ECHO_STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'how',
  'in',
  'is',
  'it',
  'of',
  'on',
  'or',
  'the',
  'that',
  'to',
  'was',
  'while',
  'with',
]);

function normalize(text: string): string {
  return realContentWords(text).join(' ');
}

function normalizeDuplicateNote(text: string): string {
  // Duplicate identity keeps formulas; prose similarity intentionally strips them.
  return text.toLowerCase().trim().replace(/\s+/gu, ' ');
}

function similarityTokens(text: string, context: string[]): string[] {
  return stripContextTokens(realContentWords(text).join(' '), context).filter(
    (token) => isRealContentWord(token) && !NOTE_ECHO_STOP_WORDS.has(token),
  );
}

const NOTE_FRAMES = [
  /^i\s+(?:wrote|write|said|say|got|get|put|used|use)\b[, ]*/i,
  /^i\s+(?:calculated|calculate|identified|identify|stated|state|explained|explain|evaluated|evaluate)\b[, ]*/i,
  /^in\s+my\s+(?:work|answer|response)\b[, ]*/i,
  /^my\s+(?:answer|work|response)\b[, ]*/i,
  /^i\s+(?:have|had)\s+(?:written|stated|shown)\b[, ]*/i,
  /^my\s+result\s+is\b[, ]*/i,
  /^in\s+my\s+response\b[, ]*/i,
];

const NOTE_FRAME_LABELS = [
  [/^i\s+wrote\b/i, 'i wrote ...'],
  [/^in\s+my\s+work\b/i, 'in my work ...'],
  [/^my\s+answer\b/i, 'my answer ...'],
  [/^i\s+said\b/i, 'i said ...'],
  [/^i\s+got\b/i, 'i got ...'],
  [/^my\s+work\s+shows\b/i, 'my work shows ...'],
  [/^my\s+result\s+is\b/i, 'my result is ...'],
  [/^in\s+my\s+response\b/i, 'in my response ...'],
] as const;

function removeNoteFrame(text: string): string {
  return NOTE_FRAMES.reduce(
    (value, frame) => value.replace(frame, ''),
    text,
  ).trim();
}

function criterionText(text: string): string {
  return text.replace(/^earn the point by\s+/i, '');
}

function echoToken(token: string): string {
  return token === 'defines' || token === 'means' ? 'mean' : token;
}

function notes(questions: Question[]): Note[] {
  return questions.flatMap((question) => {
    if (question.kind !== 'frq') return [];
    return question.rubric.flatMap((row) => [
      ...(row.scoringNotes?.acceptable ?? []).map((text) => ({
        question,
        criterion: row.criterion,
        text,
        kind: 'acceptable' as const,
      })),
      ...(row.scoringNotes?.unacceptable ?? []).map((text) => ({
        question,
        criterion: row.criterion,
        text,
        kind: 'unacceptable' as const,
      })),
    ]);
  });
}

function noteEchoScores(
  questions: Question[],
  stimuli: Stimulus[],
): {
  questionId: string;
  kind: 'acceptable' | 'unacceptable';
  similarity: number;
}[] {
  const stimulusById = new Map(
    stimuli.map((stimulus) => [stimulus.id, stimulus]),
  );
  const scores: {
    questionId: string;
    kind: 'acceptable' | 'unacceptable';
    similarity: number;
  }[] = [];
  const minimumWords =
    CONTENT_QUALITY_THRESHOLDS.noteSimilarity.minimumRealWords;
  for (const note of notes(questions)) {
    const noteText = removeNoteFrame(note.text);
    const criterion = criterionText(note.criterion);
    if (
      realContentWords(noteText).length < minimumWords ||
      realContentWords(criterion).length < minimumWords
    )
      continue;
    const stimulus = stimulusById.get(note.question.stimulusId ?? '');
    const context = [stimulus?.title ?? '', stimulus?.body ?? ''];
    const strippedNote = similarityTokens(noteText, context).map(echoToken);
    const strippedCriterion = similarityTokens(criterion, context).map(
      echoToken,
    );
    const left = new Set(strippedNote);
    const right = new Set(strippedCriterion);
    if (left.size < minimumWords || right.size < minimumWords) continue;
    const union = new Set([...left, ...right]);
    if (!union.size) continue;
    const intersection = [...left].filter((token) => right.has(token)).length;
    const similarity = intersection / union.size;
    scores.push({ questionId: note.question.id, kind: note.kind, similarity });
  }
  return scores;
}

export function noteEchoSimilarityScores(
  questions: Question[],
  stimuli: Stimulus[],
): {
  questionId: string;
  kind: 'acceptable' | 'unacceptable';
  similarity: number;
}[] {
  return noteEchoScores(questions, stimuli);
}

function noteEchoFindings(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  const findings: ContentQualityFinding[] = [];
  for (const score of noteEchoScores(questions, stimuli)) {
    const threshold =
      CONTENT_QUALITY_THRESHOLDS.noteEcho.similarity[score.kind];
    if (score.similarity < threshold) continue;
    findings.push({
      rule: 'note-echoes-criterion',
      course,
      questionId: score.questionId,
      message:
        `${score.kind} note is ${score.similarity.toFixed(2)} similar to its ` +
        `criterion after context stripping (minimum ${threshold.toFixed(2)})`,
    });
  }
  return findings;
}

function noteFrameFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const courseNotes = notes(questions);
  const threshold = CONTENT_QUALITY_THRESHOLDS.noteFrame;
  if (courseNotes.length < threshold.minimumNotes) return [];
  const frames = new Map<string, { count: number; ids: Set<string> }>();
  for (const note of courseNotes) {
    const firstPerson = NOTE_FRAME_LABELS.find(([pattern]) =>
      pattern.test(note.text),
    );
    const frame = firstPerson
      ? firstPerson[1]
      : normalize(note.text).split(' ').slice(0, 3).join(' ');
    if (frame) {
      const match = frames.get(frame) ?? { count: 0, ids: new Set<string>() };
      match.count++;
      match.ids.add(note.question.id);
      frames.set(frame, match);
    }
  }
  return [...frames].flatMap(([frame, match]) => {
    const share = match.count / courseNotes.length;
    const ids = [...match.ids].sort();
    return share > threshold.maximumShare &&
      match.count >= threshold.minimumNotes
      ? [
          {
            rule: 'note-frame' as const,
            course,
            questionId: ids[0],
            questionIds: ids,
            message:
              `first three normalized words "${frame}" occur in ` +
              `${match.count}/${courseNotes.length} notes ` +
              `(${(share * 100).toFixed(1)}%)`,
          },
        ]
      : [];
  });
}

function duplicateNoteItemFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const findings: ContentQualityFinding[] = [];
  for (const question of questions) {
    if (question.kind !== 'frq') continue;
    const rows = new Map<string, number[]>();
    question.rubric.forEach((row, index) => {
      const unique = new Set(
        [
          ...(row.scoringNotes?.acceptable ?? []),
          ...(row.scoringNotes?.unacceptable ?? []),
        ]
          .map(normalizeDuplicateNote)
          .filter((note) => note.length > 0),
      );
      for (const note of unique)
        rows.set(note, [...(rows.get(note) ?? []), index + 1]);
    });
    for (const [note, rowNumbers] of rows) {
      if (rowNumbers.length < 2) continue;
      findings.push({
        rule: 'duplicate-note-in-item',
        course,
        questionId: question.id,
        message: `the same normalized scoring note appears on rubric rows ${rowNumbers.join(', ')}: "${note}"`,
      });
    }
  }
  return findings;
}

function duplicateNoteCourseFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const seen = new Map<string, Set<string>>();
  for (const note of notes(questions)) {
    const key = normalizeDuplicateNote(note.text);
    if (
      key.length === 0 ||
      key.split(' ').length <
        CONTENT_QUALITY_THRESHOLDS.duplicateNoteAcrossItems.minimumWords
    )
      continue;
    seen.set(key, (seen.get(key) ?? new Set()).add(note.question.id));
  }
  return [...seen].flatMap(([text, ids]) =>
    ids.size >=
    CONTENT_QUALITY_THRESHOLDS.duplicateNoteAcrossItems.minimumQuestions
      ? [
          {
            rule: 'duplicate-note-across-items' as const,
            course,
            questionId: [...ids].sort()[0],
            questionIds: [...ids].sort(),
            message: `normalized note appears in ${ids.size} FRQs: "${text}"`,
          },
        ]
      : [],
  );
}

export function checkScoringNoteTemplateQuality(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  return [
    ...checkScoringNoteIntegrity(course, questions),
    ...noteEchoFindings(course, questions, stimuli),
    ...noteFrameFindings(course, questions),
    ...duplicateNoteItemFindings(course, questions),
    ...duplicateNoteCourseFindings(course, questions),
  ];
}
