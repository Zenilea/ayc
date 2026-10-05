import { beforeEach, describe, expect, it, vi } from 'vitest';

const { decide } = vi.hoisted(() => ({ decide: vi.fn() }));
vi.mock('@ayc/db', () => ({ decide }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/auth', () => ({
  identity: async () => 'owner@e2e.test',
  isAuthorized: () => true,
}));

import { decideCandidate } from './actions';

describe('decideCandidate validation', () => {
  beforeEach(() => decide.mockClear());

  it.each([
    ['', 'approved'],
    ['not-a-uuid', 'approved'],
    ['00000000-0000-0000-0000-000000000000', 'pending'],
    [null, 'rejected'],
  ])(
    'rejects invalid input %j before calling the database',
    async (id, status) => {
      await expect(decideCandidate(id, status)).rejects.toThrow(
        'Invalid candidate decision',
      );
      expect(decide).not.toHaveBeenCalled();
    },
  );

  it('accepts a UUID and supported status', async () => {
    await decideCandidate('123e4567-e89b-12d3-a456-426614174000', 'approved');
    expect(decide).toHaveBeenCalledWith(
      '123e4567-e89b-12d3-a456-426614174000',
      'approved',
      'owner@e2e.test',
    );
  });
});
