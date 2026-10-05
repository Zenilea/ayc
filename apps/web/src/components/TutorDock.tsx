'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Math } from './Math';
import { MODE_LABELS, TUTOR_MODES, type TutorMode } from '@/lib/tutor/modes';

type Turn = { role: 'student' | 'tutor'; text: string; tools?: string[] };

/**
 * The tutor panel. Replies stream in token by token, and each tool the tutor used is
 * named, because a student seeing "read the topic" understands where the answer came
 * from while one seeing nothing has to trust it.
 */
export function TutorDock({
  course,
  topicId,
  topicTitle,
  questionId,
}: {
  course: string;
  topicId: string;
  topicTitle: string;
  questionId?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<TutorMode>('explain');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState(() =>
    questionId ? `Help me understand question ${questionId}.` : '',
  );
  const [streaming, setStreaming] = useState('');
  const [toolsUsed, setToolsUsed] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [threadId, setThreadId] = useState<string | null>(null);
  const [provider, setProvider] = useState<'mock' | 'siwc' | 'gemini' | null>(
    null,
  );

  useEffect(() => {
    void fetch('/api/tutor/chat')
      .then((response) => response.json())
      .then((body: { provider: 'mock' | 'siwc' | 'gemini' }) =>
        setProvider(body.provider),
      )
      .catch(() => setProvider('mock'));
  }, []);

  // Each new topic starts a fresh conversation, so a student is never shown advice
  // about a page they have left.
  useEffect(() => {
    setTurns([]);
    setThreadId(null);
    setProblem('');
  }, [course, topicId]);

  useEffect(() => {
    if (questionId) {
      setDraft(`Help me understand question ${questionId}.`);
      if (!dialog.current?.open) dialog.current?.showModal();
    }
  }, [questionId]);

  const send = useCallback(async () => {
    const message = draft.trim();
    if (message.length === 0 || busy) return;
    setDraft('');
    setBusy(true);
    setProblem('');
    setStreaming('');
    setToolsUsed([]);
    setTurns((current) => [...current, { role: 'student', text: message }]);

    try {
      const response = await fetch('/api/tutor/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ course, topicId, mode, message, threadId }),
      });
      if (!response.ok || !response.body) {
        const detail = (await response
          .json()
          .catch(() => ({ error: `Request failed (${response.status})` }))) as {
          error?: string;
        };
        setProblem(detail.error ?? 'The tutor did not answer.');
        setTurns((current) => current.slice(0, -1));
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const tools: string[] = [];
      let text = '';

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        for (const line of chunk.split('\n')) {
          if (!line.startsWith('data: ')) continue;
          let event: Record<string, unknown>;
          try {
            event = JSON.parse(line.slice(6));
          } catch {
            continue;
          }
          if (event.type === 'delta' && typeof event.text === 'string') {
            text += event.text;
            setStreaming(text);
          } else if (event.type === 'tool' && typeof event.name === 'string') {
            tools.push(event.name);
            setToolsUsed([...tools]);
          } else if (event.type === 'final') {
            text = typeof event.text === 'string' ? event.text : text;
            if (typeof event.threadId === 'string') setThreadId(event.threadId);
          }
        }
      }

      setTurns((current) => [
        ...current,
        { role: 'tutor', text: text.trim(), tools: [...new Set(tools)] },
      ]);
    } catch {
      setProblem('The connection to the tutor dropped. Try again.');
      setTurns((current) => current.slice(0, -1));
    } finally {
      setStreaming('');
      setBusy(false);
    }
  }, [busy, course, draft, mode, threadId, topicId]);

  return (
    <div className="fixed bottom-4 right-4 z-40">
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="inline-flex min-h-12 items-center gap-2 rounded-full bg-primary px-5 font-semibold text-primary-foreground shadow-float hover:bg-slate-700 focus-visible:outline-offset-4"
      >
        Ask the tutor
      </button>
      <dialog
        ref={dialog}
        className="tutor-dialog"
        aria-labelledby="tutor-heading"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="tutor-heading"
              className="font-display text-xl font-extrabold"
            >
              {topicTitle}
            </h2>
            <p className="mt-1 text-xs text-muted">
              {provider === 'siwc'
                ? 'Running on your ChatGPT plan'
                : provider === 'gemini'
                  ? 'Running on Gemini through your Google Cloud project'
                  : 'Mock provider, deterministic replies'}
            </p>
          </div>
          <button
            type="button"
            autoFocus
            onClick={() => dialog.current?.close()}
            className="min-h-11 min-w-11 rounded-full bg-soft text-xl"
            aria-label="Close tutor panel"
          >
            ×
          </button>
        </div>

        <div
          role="group"
          aria-label="Tutor mode"
          className="mt-3 flex flex-wrap gap-2"
        >
          {TUTOR_MODES.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setMode(option)}
              aria-pressed={mode === option}
              className={`min-h-9 rounded-full px-3 text-xs font-semibold ${mode === option ? 'bg-primary text-primary-foreground' : 'bg-soft text-ink hover:bg-line'}`}
            >
              {MODE_LABELS[option]}
            </button>
          ))}
        </div>

        <div
          // tabIndex is required: the transcript scrolls, and a scrollable region with
          // no focusable content cannot be reached by keyboard.
          tabIndex={0}
          aria-live="polite"
          aria-label="Tutor conversation"
          className="mt-3 max-h-72 min-h-24 space-y-3 overflow-y-auto"
        >
          {turns.length === 0 && streaming.length === 0 && (
            <p className="leading-6 text-muted">
              Ask me anything about this topic. I will use your own practice
              questions when they help.
            </p>
          )}
          {turns.map((turn, index) => (
            <div key={index}>
              <p className="text-xs font-bold uppercase tracking-wider text-muted">
                {turn.role === 'student' ? 'You' : 'Tutor'}
              </p>
              {turn.tools && turn.tools.length > 0 && (
                <p className="mt-1 text-xs text-muted">
                  Used: {turn.tools.join(', ')}
                </p>
              )}
              <p className="mt-1 leading-7">
                <Math>{turn.text}</Math>
              </p>
            </div>
          ))}
          {streaming.length > 0 && (
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-muted">
                Tutor
              </p>
              {toolsUsed.length > 0 && (
                <p className="mt-1 text-xs text-muted">
                  Used: {toolsUsed.join(', ')}
                </p>
              )}
              <p className="mt-1 leading-7">
                <Math>{streaming}</Math>
              </p>
            </div>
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
                // Enter sends, Shift+Enter makes a new line, which is what a chat box
                // is expected to do.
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
            <button
              type="submit"
              disabled={busy || draft.trim().length === 0}
              className="min-h-11 rounded-control bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {busy ? 'Thinking' : 'Send'}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
