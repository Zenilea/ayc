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
  noteEcho: { similarity: { unacceptable: 0.6, acceptable: 0.8 } },
  noteFrame: { maximumShare: 0.15, minimumNotes: 10 },
  duplicateNoteAcrossItems: { minimumWords: 5, minimumQuestions: 2 },
  criterionFrame: { openingWords: 4, maximumShare: 0.1, minimumCriteria: 10 },
  identicalOptionSet: {
    minimumExactQuestions: 3,
    minimumSkeletonQuestions: 5,
    minimumLongOptions: 2,
    minimumOptionWords: 5,
    minimumSkeletonSimilarity: 0.6,
  },
  repeatedOptionIdeas: {
    minimumSharedOptions: 3,
    minimumJaccard: 0.15,
    minimumSmallClusterJaccard: 0.25,
    minimumQuestions: 4,
    minimumNeighborCount: 3,
    minimumNeighborShare: 0.2,
    minimumTopics: 3,
    minimumOptionWords: 4,
  },
  repeatedNonLinkedStemFrame: {
    minimumQuestions: 4,
    minimumCourseShare: 0.02,
    minimumFrameTokens: 3,
    minimumSkeletonSimilarity: 0.55,
  },
  rationaleOpener: { maximumShare: 0.01, words: 3 },
  frameSkeleton: { minimumDocumentShare: 0.02, minimumDocuments: 2 },
  optionRationaleFrame: { minimumFrameTokens: 5, minimumQuestions: 3 },
  rationalePhrase: { words: 4, minimumQuestions: 8, minimumRealWords: 3 },
  noteOpening: { maximumShare: 0.1, minimumNotes: 10 },
  noteSimilarity: { minimumRealWords: 4 },
  noteCorrection: { minimumJaccard: 0.5 },
  slotIntent: {
    maximumStimulusSets: 4,
    minimumFrameSimilarity: 0.55,
  },
  mathLostBackslash: {
    minimumLetterRunLength: 2,
  },
  mathDelimiters: {
    currencyAmountPattern: /^\s*\d+(?:,\d{3})*(?:\.\d{1,2})?(?=\s|[.,!?;:]|$)/u,
  },
  grabBagStimulus: { minimumRows: 3, minimumWordsPerDescription: 6 },
  nearDuplicateOption: { minimumJaccard: 0.6, minimumWords: 4 },
  duplicateRationaleInItem: {},
  unacceptableCloseToAcceptable: { minimumJaccard: 0.7, minimumWords: 4 },
  noteCase: {},
  repeatedPhrase: { minimumWords: 2 },
  headerPaste: {},
  stimulusFrame: {
    minimumTokenShare: 0.25,
    minimumSkeletonTokens: 6,
    minimumStimuli: 5,
    maximumTableShare: 0.6,
    minimumTableCount: 10,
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
  | 'copied-scoring-note-sentence'
  | 'note-echoes-criterion'
  | 'note-frame'
  | 'duplicate-note-in-item'
  | 'duplicate-note-across-items'
  | 'identical-option-set'
  | 'repeated-option-ideas'
  | 'repeated-non-linked-stem-frame'
  | 'rationale-opener-share'
  | 'stripped-rationale'
  | 'stimulus-frame'
  | 'acronym-case'
  | 'rationale-phrase-frame'
  | 'note-correction'
  | 'slot-intent'
  | 'string-whitespace'
  | 'math-lost-backslash'
  | 'math-delimiters'
  | 'grab-bag-stimulus'
  | 'near-duplicate-option'
  | 'duplicate-rationale-in-item'
  | 'unacceptable-close-to-acceptable'
  | 'note-case'
  | 'header-paste'
  | 'criterion-frame'
  | 'math-markup'
  | 'mcq-stem-form'
  | 'mcq-option-form'
  | 'rationale-arithmetic'
  | 'tex-paren-script'
  | 'rubric-part-labels'
  | 'stale-referent'
  | 'closing-repeat'
  | 'note-substance'
  | 'lumped-criterion'
  | 'giveaway'
  | 'option-duplicate'
  | 'repeated-phrase'
  | 'math-percent'
  | 'math-mangled-command';

export type ContentQualityFinding = {
  rule: ContentQualityRule;
  course: string;
  questionId?: string;
  questionIds?: string[];
  stimulusIds?: string[];
  message: string;
  advisory?: boolean;
};
