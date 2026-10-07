import { describe, expect, it } from 'vitest';
import { mockExamLaunchError } from './mock-exam-launch';

describe('mockExamLaunchError', () => {
  it('returns a readable fallback for a non-JSON failed response', async () => {
    const response = new Response('<html>server error</html>', {
      status: 500,
      headers: { 'content-type': 'text/html' },
    });

    await expect(
      mockExamLaunchError(response, 'Could not start this exam.'),
    ).resolves.toBe('Could not start this exam.');
  });

  it('keeps the API message for a valid JSON error response', async () => {
    const response = Response.json(
      { error: 'This unit needs more questions.' },
      { status: 400 },
    );

    await expect(
      mockExamLaunchError(response, 'Could not start this test.'),
    ).resolves.toBe('This unit needs more questions.');
  });
});
