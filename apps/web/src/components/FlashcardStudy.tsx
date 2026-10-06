'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Math } from './Math';
import { usePrefersReducedMotion } from '@/lib/use-prefers-reduced-motion';
import { useHydrated } from '@/lib/use-hydrated';
import { Button } from './ui/button';

export type StudyCard = { id: string; front: string; back: string };

export function flashcardKeyboardAction(
  key: {
    code: string;
    key: string;
    altKey: boolean;
    ctrlKey: boolean;
    metaKey: boolean;
    targetTagName?: string;
  },
  flipped: boolean,
): 'flip' | 'again' | 'good' | null {
  if (
    key.altKey ||
    key.ctrlKey ||
    key.metaKey ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(key.targetTagName ?? '')
  )
    return null;
  if (key.code === 'Space' && !flipped) return 'flip';
  if (key.key === '1' && flipped) return 'again';
  if (key.key === '2' && flipped) return 'good';
  return null;
}

export function FlashcardStudy({
  course,
  cards,
  backHref,
  backLabel = 'Back to topic',
}: {
  course: string;
  cards: StudyCard[];
  backHref: string;
  backLabel?: string;
}) {
  const [deck, setDeck] = useState(cards);
  const [position, setPosition] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [good, setGood] = useState(0);
  const [again, setAgain] = useState<StudyCard[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const hydrated = useHydrated();
  const reducedMotion = usePrefersReducedMotion();
  const transformTransition = reducedMotion
    ? ''
    : 'transition-transform duration-200';
  const current = deck[position];
  const flip = useCallback(() => {
    if (current && !saving) setFlipped((value) => !value);
  }, [current, saving]);

  const rate = useCallback(
    async (rating: 'again' | 'good') => {
      if (!current || !flipped || saving) return;
      setSaving(true);
      setError('');
      try {
        const response = await fetch('/api/flashcards/rate', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ course, cardId: current.id, rating }),
        });
        if (!response.ok)
          throw new Error('Could not save this review. Try again.');
        if (rating === 'good') setGood((value) => value + 1);
        else setAgain((value) => [...value, current]);
        setPosition((value) => value + 1);
        setFlipped(false);
      } catch {
        setError('Could not save this review. Try again.');
      } finally {
        setSaving(false);
      }
    },
    [course, current, flipped, saving],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const action = flashcardKeyboardAction(
        {
          code: event.code,
          key: event.key,
          altKey: event.altKey,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          targetTagName:
            event.target instanceof HTMLElement ? event.target.tagName : '',
        },
        flipped,
      );
      if (action === 'flip') {
        event.preventDefault();
        flip();
      } else if (action === 'again') void rate('again');
      else if (action === 'good') void rate('good');
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flip, flipped, rate]);

  if (deck.length === 0) return null;
  if (position >= deck.length)
    return (
      <section
        className="rounded-card border border-line bg-paper p-6 shadow-card"
        aria-labelledby="flashcards-end"
        data-flashcards-hydrated={hydrated ? 'true' : 'false'}
      >
        <h2
          id="flashcards-end"
          className="font-display text-2xl font-extrabold"
        >
          {good} got it, {again.length} still learning
        </h2>
        <div className="mt-6 flex flex-wrap gap-3">
          {again.length > 0 && (
            <Button
              type="button"
              onClick={() => {
                setDeck(again);
                setPosition(0);
                setGood(0);
                setAgain([]);
                setFlipped(false);
              }}
              size="large"
            >
              Go again
            </Button>
          )}
          <Link
            href={backHref}
            className={[
              'inline-flex min-h-12 items-center rounded-control border border-line',
              'px-5 font-semibold hover:border-ink',
            ].join(' ')}
          >
            {backLabel}
          </Link>
        </div>
      </section>
    );

  return (
    <section
      className="mx-auto w-full max-w-2xl"
      aria-label="Flashcard study"
      data-flashcards-hydrated={hydrated ? 'true' : 'false'}
    >
      <p className="mb-3 text-sm font-semibold text-muted" aria-live="polite">
        Card {position + 1} of {deck.length}
      </p>
      <div className="[perspective:1000px]">
        <div
          className={`min-h-64 rounded-card border border-line bg-paper p-6 shadow-card ${transformTransition}`}
          style={{ transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)' }}
          aria-live="polite"
        >
          <div
            style={{ transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)' }}
          >
            <p className="mb-3 text-sm font-semibold text-muted">Prompt</p>
            <p className="text-xl font-semibold leading-8">
              <Math>{current.front}</Math>
            </p>
            {flipped && (
              <div className="mt-6 border-t border-line pt-4">
                <p className="mb-3 text-sm font-semibold text-muted">Answer</p>
                <p className="text-xl font-semibold leading-8">
                  <Math>{current.back}</Math>
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm font-semibold text-muted">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        {!flipped ? (
          <Button
            type="button"
            onClick={flip}
            className="min-h-12 font-semibold"
          >
            Show answer
          </Button>
        ) : (
          <>
            <Button
              type="button"
              disabled={saving}
              aria-keyshortcuts="1"
              onClick={() => void rate('again')}
              variant="secondary"
              size="large"
              className="disabled:cursor-wait"
            >
              Still learning
              <kbd
                aria-hidden="true"
                className="pointer-coarse:hidden ml-2 rounded border border-line px-2 py-1 text-xs text-muted"
              >
                1
              </kbd>
            </Button>
            <Button
              type="button"
              disabled={saving}
              aria-keyshortcuts="2"
              onClick={() => void rate('good')}
              size="large"
              className="disabled:cursor-wait"
            >
              Got it
              <kbd
                aria-hidden="true"
                className="pointer-coarse:hidden ml-2 rounded border border-line px-2 py-1 text-xs text-muted"
              >
                2
              </kbd>
            </Button>
          </>
        )}
      </div>
    </section>
  );
}
