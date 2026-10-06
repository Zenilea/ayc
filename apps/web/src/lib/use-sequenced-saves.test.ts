import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useCallback: <Callback extends (...args: never[]) => unknown>(
      callback: Callback,
    ) => callback,
    useEffect: () => undefined,
    useRef: <Value>(current: Value) => ({ current }),
    useState: <Value>(initial: Value) => [initial, () => undefined],
  };
});

import { useSequencedSaves } from './use-sequenced-saves';

describe('useSequencedSaves', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('flushes typed FRQ text at the deadline without waiting for blur', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn<
      (...args: Parameters<typeof fetch>) => Promise<Response>
    >(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const saves = useSequencedSaves('exam-1', {});

    void saves.saveAnswer('frq-1', 'The typed response.', 800);
    await vi.advanceTimersByTimeAsync(500);
    expect(fetchMock).not.toHaveBeenCalled();

    await saves.flush();

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(JSON.parse(fetchMock.mock.calls[0]![1]!.body as string)).toEqual({
      questionId: 'frq-1',
      answer: 'The typed response.',
      sequence: 1,
    });
  });

  it('sequences answer saves and waits for flags before flushing', async () => {
    const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchMock = vi.fn<
      (...args: Parameters<typeof fetch>) => Promise<Response>
    >(async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        url: String(input),
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      });
      return new Response(null, { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const saves = useSequencedSaves('exam-2', { mcq: 4 });

    void saves.saveAnswer('mcq', 'A');
    void saves.saveAnswer('mcq', 'B');
    void saves.saveFlag('mcq', true);
    expect(await saves.flush()).toBe(true);
    expect(requests).toEqual([
      {
        url: '/api/mock-exams/exam-2/answers',
        body: { questionId: 'mcq', answer: 'A', sequence: 5 },
      },
      {
        url: '/api/mock-exams/exam-2/answers',
        body: { questionId: 'mcq', answer: 'B', sequence: 6 },
      },
      {
        url: '/api/mock-exams/exam-2/flags',
        body: { questionId: 'mcq', flagged: true },
      },
    ]);
  });
});
