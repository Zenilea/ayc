export type TutorStreamEvent = Record<string, unknown>;
export type TutorTurnView = {
  role: 'student' | 'tutor';
  text: string;
  tools?: string[];
  status?: 'cut_off' | 'blocked' | 'empty' | 'round_limit';
};

/** Incremental parser that retains partial SSE blocks until their boundary arrives. */
export class TutorSseParser {
  private buffer = '';

  push(chunk: string, final = false): TutorStreamEvent[] {
    this.buffer = `${this.buffer}${chunk}`.replace(/\r\n/g, '\n');
    const events: TutorStreamEvent[] = [];
    let boundary = this.buffer.indexOf('\n\n');
    while (boundary !== -1) {
      const block = this.buffer.slice(0, boundary);
      this.buffer = this.buffer.slice(boundary + 2);
      this.readBlock(block, events);
      boundary = this.buffer.indexOf('\n\n');
    }
    if (final && this.buffer.trim()) {
      this.readBlock(this.buffer, events);
      this.buffer = '';
    }
    return events;
  }

  private readBlock(block: string, events: TutorStreamEvent[]) {
    const data = block
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n');
    if (!data) return;
    try {
      const event: unknown = JSON.parse(data);
      if (
        typeof event === 'object' &&
        event !== null &&
        !Array.isArray(event)
      ) {
        events.push(event as TutorStreamEvent);
      }
    } catch {
      // An incomplete or malformed frame cannot become a tutor reply.
    }
  }
}

export async function readTutorStream(
  stream: ReadableStream<Uint8Array>,
  onEvent: (event: TutorStreamEvent) => void,
) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  const parser = new TutorSseParser();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      const chunk = decoder.decode(value, { stream: !done });
      parser.push(chunk, done).forEach(onEvent);
      if (done) return;
    }
  } finally {
    reader.releaseLock();
  }
}
