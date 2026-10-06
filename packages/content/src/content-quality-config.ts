export const CONTENT_QUALITY_THRESHOLDS = {
  longestCorrectOptionShare: 0.25,
  repeatedRationale: { minimumWords: 6, minimumQuestions: 3 },
  repeatedLinkedStem: { minimumQuestions: 3, minimumSkeletonTokens: 3 },
  repeatedStimulusSequence: { minimumSets: 2 },
  tableSkeleton: { minimumStimuli: 3 },
  excessPrecision: { minimumSignificantDigits: 6 },
  copiedScoringNoteSentence: { minimumWords: 8, minimumQuestions: 2 },
  stemTemplate: { minimumPoolSize: 20, maximumShare: 0.2 },
  keyPosition: { maximumShare: 0.4 },
  stimulusRepeatedWords: { minimumWords: 12 },
  stimulusShare: {
    biology: 0.3,
    psychology: 0.3,
    'physics-1': 0.25,
    'calculus-bc': 0.06,
  },
  uniformStimulusSets: { minimumSetCount: 5 },
  typedFrqDepth: { minimumPerType: 6 },
  reusedNoteClause: { minimumWords: 7, minimumQuestions: 3 },
  templatedStimuli: {
    minimumFirstSentenceReuses: 3,
    labelCount: 4,
  },
} as const;

export type ContentQualityRule =
  | 'stem-template'
  | 'key-position'
  | 'copied-scoring-note'
  | 'reused-note-clause'
  | 'stimulus-first-sentence-reuse'
  | 'label-table-stimulus'
  | 'stimulus-repetition'
  | 'stimulus-share'
  | 'uniform-stimulus-set-size'
  | 'typed-frq-depth'
  | 'math-formatting'
  | 'ambiguous-integrand'
  | 'repeated-rationale'
  | 'repeated-linked-stem'
  | 'repeated-stimulus-sequence'
  | 'table-skeleton'
  | 'excess-precision'
  | 'copied-scoring-note-sentence';

export type ContentQualityFinding = {
  rule: ContentQualityRule;
  course: string;
  questionId?: string;
  questionIds?: string[];
  stimulusIds?: string[];
  message: string;
};
