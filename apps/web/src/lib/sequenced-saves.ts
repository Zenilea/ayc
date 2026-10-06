type SaveKey = `answer:${string}` | `flag:${string}`;
type SaveSnapshot = {
  inFlight: Record<string, number>;
  errors: Record<string, string>;
};
type PendingSave = Promise<boolean>;

const SAVE_ERRORS = {
  answer:
    'Your answer could not be saved. Check your connection and try again.',
  flag: 'Your flag could not be saved. Check your connection and try again.',
} as const;

/** Owns the queue so a flush always observes the latest drafts and pending writes. */
export class SequencedSaves {
  private readonly sequences: Record<string, number>;
  private readonly drafts = new Map<string, string>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly pending = new Set<PendingSave>();
  private readonly failedKeys = new Set<SaveKey>();
  private readonly flights = new Map<SaveKey, number>();
  private readonly errors = new Map<SaveKey, string>();

  constructor(
    private readonly examId: string,
    initialSequences: Record<string, number>,
    private readonly onChange: (snapshot: SaveSnapshot) => void,
  ) {
    this.sequences = { ...initialSequences };
  }

  saveAnswer(questionId: string, answer: string, debounceMs = 0): PendingSave {
    this.drafts.set(questionId, answer);
    this.clearTimer(questionId);
    if (debounceMs <= 0) return this.persistAnswer(questionId);
    const timer = setTimeout(() => {
      void this.persistAnswer(questionId);
    }, debounceMs);
    this.timers.set(questionId, timer);
    return Promise.resolve(true);
  }

  saveFlag(questionId: string, flagged: boolean): PendingSave {
    return this.send(
      `flag:${questionId}`,
      `/api/mock-exams/${this.examId}/flags`,
      { questionId, flagged },
    );
  }

  async flush(): Promise<boolean> {
    for (const questionId of [...this.drafts.keys()])
      void this.persistAnswer(questionId);
    let successful = true;
    while (this.pending.size > 0) {
      const results = await Promise.all([...this.pending]);
      successful = results.every(Boolean) && successful;
    }
    return successful && this.failedKeys.size === 0;
  }

  dispose() {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  isSaving(kind: 'answer' | 'flag', questionId: string) {
    return (this.flights.get(`${kind}:${questionId}`) ?? 0) > 0;
  }

  errorFor(kind: 'answer' | 'flag', questionId: string) {
    return this.errors.get(`${kind}:${questionId}`) ?? '';
  }

  private persistAnswer(questionId: string): PendingSave {
    const answer = this.drafts.get(questionId);
    if (answer === undefined) return Promise.resolve(true);
    this.drafts.delete(questionId);
    this.clearTimer(questionId);
    const sequence = (this.sequences[questionId] ?? 0) + 1;
    this.sequences[questionId] = sequence;
    return this.send(
      `answer:${questionId}`,
      `/api/mock-exams/${this.examId}/answers`,
      { questionId, answer, sequence },
    );
  }

  /** Answers and flags share one request, error, and in-flight path. */
  private send(key: SaveKey, url: string, body: object): PendingSave {
    this.changeFlight(key, 1);
    this.errors.delete(key);
    this.failedKeys.delete(key);
    this.publish();
    const save = fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then((response) => {
        if (!response.ok) throw new Error('Save failed');
        return true;
      })
      .catch(() => {
        this.failedKeys.add(key);
        this.errors.set(
          key,
          SAVE_ERRORS[key.startsWith('answer:') ? 'answer' : 'flag'],
        );
        this.publish();
        return false;
      })
      .finally(() => {
        this.changeFlight(key, -1);
        this.publish();
      });
    this.pending.add(save);
    void save.finally(() => this.pending.delete(save));
    return save;
  }

  private clearTimer(questionId: string) {
    const timer = this.timers.get(questionId);
    if (timer) clearTimeout(timer);
    this.timers.delete(questionId);
  }

  private changeFlight(key: SaveKey, delta: number) {
    const count = (this.flights.get(key) ?? 0) + delta;
    if (count <= 0) this.flights.delete(key);
    else this.flights.set(key, count);
  }

  private publish() {
    this.onChange({
      inFlight: Object.fromEntries(this.flights),
      errors: Object.fromEntries(this.errors),
    });
  }
}
