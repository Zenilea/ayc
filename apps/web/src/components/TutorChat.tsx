'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { MODE_LABELS, TUTOR_MODES, type TutorMode } from '@/lib/tutor/modes';
import { readTutorStream, type TutorTurnView } from '@/lib/tutor/client-stream';
import {
  apiErrorResponseSchema,
  tutorChatConfigResponseSchema,
} from '@/lib/api-schemas';
import { QuestionStem } from './PracticeItemShared';
import { TutorMarkdown } from './TutorMarkdown';

type SavedTurn = { role: 'user' | 'assistant'; content: string };

export function TutorChat({
  course,
  topicId,
  topicTitle,
  questionExcerpt,
  initialThreadId = null,
  initialTurns = [],
  onThreadId,
}: {
  course: string;
  topicId: string;
  topicTitle: string;
  questionExcerpt?: string;
  initialThreadId?: string | null;
  initialTurns?: SavedTurn[];
  onThreadId?: (threadId: string) => void;
}) {
  const [mode, setMode] = useState<TutorMode>('explain');
  const [turns, setTurns] = useState<TutorTurnView[]>(() =>
    initialTurns.map((turn) => ({
      role: turn.role === 'user' ? 'student' : 'tutor',
      text: turn.content,
    })),
  );
  const [draft, setDraft] = useState(() =>
    questionExcerpt ? `Help me understand: “${questionExcerpt}”` : '',
  );
  const [streaming, setStreaming] = useState('');
  const [toolsUsed, setToolsUsed] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [threadId, setThreadId] = useState(initialThreadId);
  const [providerInfo, setProviderInfo] = useState<string | null>(null);
  const [completedAnnouncement, setCompletedAnnouncement] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/tutor/chat', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          const parsed = apiErrorResponseSchema.safeParse(
            await response.json(),
          );
          throw new Error(
            parsed.success ? parsed.data.error : 'Tutor configuration error.',
          );
        }
        const body = tutorChatConfigResponseSchema.parse(await response.json());
        setProviderInfo(body.providerInfo);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError')
          return;
        setProblem(
          error instanceof Error ? error.message : 'Tutor configuration error.',
        );
      });
    return () => controller.abort();
  }, []);

  const send = useCallback(async () => {
    const message = draft.trim();
    if (!message || busy) return;
    setDraft('');
    setBusy(true);
    setProblem('');
    setStreaming('');
    setToolsUsed([]);
    setCompletedAnnouncement('');
    setTurns((current) => [...current, { role: 'student', text: message }]);
    const tools: string[] = [];
    let text = '';
    let finalReceived = false;
    try {
      const response = await fetch('/api/tutor/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ course, topicId, mode, message, threadId }),
      });
      if (!response.ok || !response.body) {
        const body = apiErrorResponseSchema.safeParse(
          await response.json().catch(() => null),
        );
        throw new Error(
          (body.success ? body.data.error : undefined) ??
            `The tutor could not answer (${response.status}).`,
        );
      }
      await readTutorStream(response.body, (event) => {
        if (event.type === 'delta' && typeof event.text === 'string') {
          text += event.text;
          setStreaming(text);
        } else if (event.type === 'tool' && typeof event.name === 'string') {
          tools.push(event.name);
          setToolsUsed([...tools]);
        } else if (event.type === 'final') {
          finalReceived = true;
          text = typeof event.text === 'string' ? event.text : text;
          const nextThreadId =
            typeof event.threadId === 'string' ? event.threadId : null;
          if (nextThreadId) {
            setThreadId(nextThreadId);
            onThreadId?.(nextThreadId);
          }
          const status = [
            'cut_off',
            'blocked',
            'empty',
            'round_limit',
          ].includes(String(event.status))
            ? (event.status as TutorTurnView['status'])
            : undefined;
          const reply = text.trim() || 'The tutor did not return a reply.';
          setTurns((current) => [
            ...current,
            {
              role: 'tutor',
              text: reply,
              tools: [...new Set(tools)],
              status: status ?? (!text.trim() ? 'empty' : undefined),
            },
          ]);
          setCompletedAnnouncement(
            `${reply}${status ? ` ${statusText(status)}` : ''}`,
          );
        } else if (
          event.type === 'error' &&
          typeof event.message === 'string'
        ) {
          setProblem(event.message);
        }
      });
      if (!finalReceived)
        throw new Error(
          'The tutor connection ended before the reply was complete. Try again.',
        );
    } catch (error) {
      setProblem(
        error instanceof Error
          ? error.message
          : 'The connection to the tutor dropped. Try again.',
      );
      setTurns((current) => current.slice(0, -1));
    } finally {
      setStreaming('');
      setBusy(false);
    }
  }, [busy, course, draft, mode, onThreadId, threadId, topicId]);

  return (
    <section className="flex min-h-0 flex-col" aria-label="Tutor chat">
      {providerInfo ? (
        <p className="mt-1 text-xs text-muted">{providerInfo}</p>
      ) : null}
      <div
        role="group"
        aria-label="Tutor mode"
        className="mt-3 flex flex-wrap gap-2"
      >
        {TUTOR_MODES.map((option) => (
          <Button
            variant={mode === option ? 'primary' : 'quiet'}
            key={option}
            type="button"
            onClick={() => setMode(option)}
            aria-pressed={mode === option}
            size="compact"
            className="rounded-full"
          >
            {MODE_LABELS[option]}
          </Button>
        ))}
      </div>
      {questionExcerpt && (
        <section
          aria-label="Question context"
          className="mt-3 rounded-control bg-soft p-4"
        >
          <h3 className="mb-2 text-sm font-semibold">Question context</h3>
          <QuestionStem stem={questionExcerpt} />
        </section>
      )}
      <div
        role="log"
        aria-live="polite"
        aria-label="Tutor conversation"
        className="mt-3 min-h-24 flex-1 space-y-4 overflow-y-auto"
      >
        {turns.length === 0 && streaming.length === 0 && (
          <p className="leading-6 text-muted">
            Ask about {topicTitle}. The tutor can use the topic notes and your
            practice questions.
          </p>
        )}
        {turns.map((turn, index) => (
          <article key={`${index}-${turn.role}`}>
            <p className="text-xs font-bold text-muted">
              {turn.role === 'student' ? 'You' : 'Tutor'}
            </p>
            {turn.tools && turn.tools.length > 0 && (
              <p className="mt-1 text-xs text-muted">
                Used: {turn.tools.join(', ')}
              </p>
            )}
            <div className="mt-1">
              <TutorMarkdown text={turn.text} />
            </div>
            {turn.status && (
              <p className="mt-2 text-sm font-semibold text-muted">
                {statusText(turn.status)}
              </p>
            )}
          </article>
        ))}
        {streaming.length > 0 && (
          <article aria-hidden="true">
            <p className="text-xs font-bold text-muted">Tutor is replying</p>
            {toolsUsed.length > 0 && (
              <p className="mt-1 text-xs text-muted">
                Used: {toolsUsed.join(', ')}
              </p>
            )}
            <div className="mt-1">
              <TutorMarkdown text={streaming} />
            </div>
          </article>
        )}
        {problem && (
          <p
            role="alert"
            className="text-sm font-semibold text-[var(--color-not-yet)]"
          >
            {problem}
          </p>
        )}
      </div>
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {completedAnnouncement}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
        className="mt-3"
      >
        <label className="block">
          <span className="sr-only">Ask the tutor</span>
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
            rows={2}
            placeholder={`Ask about ${topicTitle}`}
            className="w-full rounded-control border border-line bg-paper px-3 py-2 text-sm leading-6"
          />
        </label>
        <div className="mt-2 flex justify-end">
          <Button
            variant="primary"
            type="submit"
            disabled={busy || draft.trim().length === 0}
            className="text-sm"
          >
            {busy ? 'Thinking' : 'Send'}
          </Button>
        </div>
      </form>
    </section>
  );
}

function statusText(status: NonNullable<TutorTurnView['status']>) {
  if (status === 'cut_off')
    return 'This reply was cut off. Ask for the next part.';
  if (status === 'blocked') return 'The tutor could not provide this reply.';
  if (status === 'round_limit')
    return 'The tutor reached its step limit. Try asking one thing at a time.';
  return 'The tutor did not return a reply.';
}
