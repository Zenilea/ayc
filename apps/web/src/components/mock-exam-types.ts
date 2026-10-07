export type MockExamQuestion = {
  id: string;
  stem: string;
  difficulty: 1 | 2 | 3;
  kind: 'mcq';
  options: { key: string; text: string }[];
  stimulus?: { title: string; body: string; note?: string };
};

export type MockExamState = {
  id: string;
  partIndex: number;
  kind?: 'mock' | 'unit' | 'challenge';
  questions: MockExamQuestion[];
  frqQuestions: {
    id: string;
    stem: string;
    difficulty: 1 | 2 | 3;
    frqType?: string;
    points: number;
  }[];
  section: 'mcq' | 'frq';
  frqAnswers: Record<string, string>;
  frqAnswerSequences: Record<string, number>;
  frqDeadlineAt: string | Date | null;
  answers: Record<string, string>;
  answerSequences: Record<string, number>;
  flags: string[];
  deadlineAt: string | Date | null;
  startedAt: string | Date;
  serverNow: string | Date;
  partLabel?: string;
  hasNextPart?: boolean;
  hasNextInSection?: boolean;
  nextPartLabel?: string;
};
