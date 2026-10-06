import { afterEach, describe, expect, it, vi } from 'vitest';
import { SequencedSaves } from './sequenced-saves';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('SequencedSaves', () => {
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
    const saves = new SequencedSaves('exam-1', {}, () => undefined);

    void saves.saveAnswer('frq-1', 'The typed response.', 800);
    await vi.advanceTimersByTimeAsync(500);
    expect(fetchMock).not.toHaveBeenCalled();

    await saves.flush();

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toEqual({
      questionId: 'frq-1',
      answer: 'The typed response.',
      sequence: 1,
    });
  });

  it('sequences answers and uses one save path for flags', async () => {
    const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        requests.push({
          url: String(input),
          body: JSON.parse(String(init?.body)) as Record<string, unknown>,
        });
        return new Response(null, { status: 200 });
      },
    );
    vi.stubGlobal('fetch', fetchMock);
    const saves = new SequencedSaves('exam-2', { mcq: 4 }, () => undefined);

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

  it('flushes writes added after its first pending snapshot', async () => {
    const first = deferred<Response>();
    const later = deferred<Response>();
    const fetchMock = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(later.promise);
    vi.stubGlobal('fetch', fetchMock);
    const saves = new SequencedSaves('exam-3', {}, () => undefined);

    void saves.saveAnswer('mcq', 'A');
    let flushed = false;
    const flush = saves.flush().then((result) => {
      flushed = result;
    });
    const flagSave = saves.saveFlag('mcq', true);
    first.resolve(new Response(null, { status: 200 }));
    await Promise.resolve();
    await Promise.resolve();

    expect(flushed).toBe(false);
    later.resolve(new Response(null, { status: 200 }));
    await Promise.all([flush, flagSave]);
    expect(flushed).toBe(true);
  });
});
