'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type SaveKind = 'answer' | 'flag';
type PendingSave = Promise<boolean>;

export function useSequencedSaves(
  examId: string,
  initialSequences: Record<string, number>,
) {
  const sequences = useRef({ ...initialSequences });
  const drafts = useRef(new Map<string, string>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const pending = useRef(new Set<PendingSave>());
  const errorKeys = useRef(new Set<string>());
  const [inFlight, setInFlight] = useState<Record<string, number>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  const updateFlight = useCallback((key: string, delta: number) => {
    setInFlight((current) => {
      const count = (current[key] ?? 0) + delta;
      if (count <= 0) {
        const next = { ...current };
        delete next[key];
        return next;
      }
      return { ...current, [key]: count };
    });
  }, []);

  const persistAnswer = useCallback(
    (questionId: string): PendingSave => {
      const answer = drafts.current.get(questionId);
      if (answer === undefined) return Promise.resolve(true);
      drafts.current.delete(questionId);
      const timer = timers.current.get(questionId);
      if (timer) clearTimeout(timer);
      timers.current.delete(questionId);
      const sequence = (sequences.current[questionId] ?? 0) + 1;
      sequences.current[questionId] = sequence;
      const key = `answer:${questionId}`;
      updateFlight(key, 1);
      setErrors((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
      errorKeys.current.delete(key);
      const save = fetch(`/api/mock-exams/${examId}/answers`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ questionId, answer, sequence }),
      })
        .then((response) => {
          if (!response.ok) throw new Error('Answer save failed');
          return true;
        })
        .catch(() => {
          errorKeys.current.add(key);
          setErrors((current) => ({
            ...current,
            [key]:
              'Your answer could not be saved. Check your connection and try again.',
          }));
          return false;
        })
        .finally(() => updateFlight(key, -1));
      pending.current.add(save);
      void save.finally(() => pending.current.delete(save));
      return save;
    },
    [examId, updateFlight],
  );

  const saveAnswer = useCallback(
    (questionId: string, answer: string, debounceMs = 0): PendingSave => {
      drafts.current.set(questionId, answer);
      const existing = timers.current.get(questionId);
      if (existing) clearTimeout(existing);
      if (debounceMs <= 0) return persistAnswer(questionId);
      const timer = setTimeout(() => {
        void persistAnswer(questionId);
      }, debounceMs);
      timers.current.set(questionId, timer);
      return Promise.resolve(true);
    },
    [persistAnswer],
  );

  const saveFlag = useCallback(
    (questionId: string, flagged: boolean): PendingSave => {
      const key = `flag:${questionId}`;
      updateFlight(key, 1);
      setErrors((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
      errorKeys.current.delete(key);
      const save = fetch(`/api/mock-exams/${examId}/flags`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ questionId, flagged }),
      })
        .then((response) => {
          if (!response.ok) throw new Error('Flag save failed');
          return true;
        })
        .catch(() => {
          errorKeys.current.add(key);
          setErrors((current) => ({
            ...current,
            [key]:
              'Your flag could not be saved. Check your connection and try again.',
          }));
          return false;
        })
        .finally(() => updateFlight(key, -1));
      pending.current.add(save);
      void save.finally(() => pending.current.delete(save));
      return save;
    },
    [examId, updateFlight],
  );

  const flush = useCallback(async () => {
    for (const questionId of drafts.current.keys()) {
      void persistAnswer(questionId);
    }
    let successful = true;
    while (pending.current.size > 0) {
      const results = await Promise.all([...pending.current]);
      successful = results.every(Boolean) && successful;
    }
    return successful && errorKeys.current.size === 0;
  }, [persistAnswer]);

  useEffect(
    () => () => {
      for (const timer of timers.current.values()) clearTimeout(timer);
    },
    [],
  );

  const isSaving = useCallback(
    (kind: SaveKind, questionId: string) =>
      (inFlight[`${kind}:${questionId}`] ?? 0) > 0,
    [inFlight],
  );
  const errorFor = useCallback(
    (kind: SaveKind, questionId: string) =>
      errors[`${kind}:${questionId}`] ?? '',
    [errors],
  );

  return {
    saveAnswer,
    saveFlag,
    flush,
    isSaving,
    errorFor,
  };
}
