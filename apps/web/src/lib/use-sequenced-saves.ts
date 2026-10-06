'use client';

import { useCallback, useEffect, useState } from 'react';
import { SequencedSaves } from './sequenced-saves';

export function useSequencedSaves(
  examId: string,
  initialSequences: Record<string, number>,
) {
  const [snapshot, setSnapshot] = useState({
    inFlight: {} as Record<string, number>,
    errors: {} as Record<string, string>,
  });
  const [manager] = useState(
    () => new SequencedSaves(examId, initialSequences, setSnapshot),
  );

  useEffect(() => () => manager.dispose(), [manager]);
  const flush = useCallback(() => manager.flush(), [manager]);

  const saveAnswer = useCallback(
    (questionId: string, answer: string, debounceMs = 0) =>
      manager.saveAnswer(questionId, answer, debounceMs),
    [manager],
  );
  const saveFlag = useCallback(
    (questionId: string, flagged: boolean) =>
      manager.saveFlag(questionId, flagged),
    [manager],
  );
  const isSaving = useCallback(
    (kind: 'answer' | 'flag', questionId: string) =>
      (snapshot.inFlight[`${kind}:${questionId}`] ?? 0) > 0,
    [snapshot.inFlight],
  );
  const errorFor = useCallback(
    (kind: 'answer' | 'flag', questionId: string) =>
      snapshot.errors[`${kind}:${questionId}`] ?? '',
    [snapshot.errors],
  );

  return {
    saveAnswer,
    saveFlag,
    flush,
    isSaving,
    errorFor,
  };
}
