import { describe, expect, it } from 'vitest';
import { TutorSseParser } from '../src/lib/tutor/client-stream';

describe('tutor browser SSE parser', () => {
  it('buffers an event split in the middle of a data line and keeps final thread ids', () => {
    const parser = new TutorSseParser();
    const frame =
      'data: {"type":"final","text":"Done","threadId":"thread-123"}\n\n';
    const split = frame.indexOf('threadId') + 4;
    expect(parser.push(frame.slice(0, split))).toEqual([]);
    expect(parser.push(frame.slice(split))).toEqual([
      { type: 'final', text: 'Done', threadId: 'thread-123' },
    ]);
  });

  it('reads multiple CRLF events and flushes a final frame without a trailing boundary', () => {
    const parser = new TutorSseParser();
    expect(
      parser.push(
        'data: {"type":"delta","text":"A"}\r\n\r\ndata: {"type":"final"}',
        true,
      ),
    ).toEqual([{ type: 'delta', text: 'A' }, { type: 'final' }]);
  });

  it('normalizes CRLF even when the network chunk ends between CR and LF', () => {
    const parser = new TutorSseParser();
    expect(parser.push('data: {"type":"final"}\r')).toEqual([]);
    expect(parser.push('\n\r')).toEqual([]);
    expect(parser.push('\n')).toEqual([{ type: 'final' }]);
  });
});
