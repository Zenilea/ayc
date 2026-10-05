import { describe, expect, it } from 'vitest';
import { countdown, daysToExam, examLine, examWhen } from './exam';

const exam = {
  date: '2027-05-03',
  session: 'afternoon' as const,
  sourceUrl: 'https://example.com',
};

describe('exam countdown', () => {
  it('counts days', () => {
    expect(countdown('2027-05-03', new Date(2027, 3, 23, 22, 0))).toEqual({
      state: 'future',
      days: 10,
    });
  });
  it('says tomorrow and today', () => {
    expect(countdown('2027-05-03', new Date(2027, 4, 2, 23, 59)).state).toBe(
      'tomorrow',
    );
    expect(countdown('2027-05-03', new Date(2027, 4, 3, 0, 1)).state).toBe(
      'today',
    );
  });
  it('says past once the date has gone', () => {
    expect(countdown('2027-05-03', new Date(2027, 4, 4, 0, 1))).toEqual({
      state: 'past',
      days: 0,
    });
  });
  it('counts calendar days across a DST boundary', () => {
    // 2027-03-14 is US spring forward: that day is 23 hours long.
    expect(daysToExam('2027-03-15', new Date(2027, 2, 13, 23, 30))).toBe(2);
    expect(daysToExam('2027-11-08', new Date(2027, 10, 6, 0, 30))).toBe(2);
  });
  it('formats the line', () => {
    expect(examWhen(exam)).toBe('Mon, May 3 2027, afternoon');
    expect(examLine('AP Biology', exam, new Date(2027, 3, 23))).toBe(
      'AP Biology exam in 10 days · Mon, May 3 2027, afternoon',
    );
    expect(examLine('AP Biology', exam, new Date(2027, 4, 2))).toContain(
      'exam tomorrow',
    );
    expect(examLine('AP Biology', exam, new Date(2027, 4, 3))).toContain(
      'exam today',
    );
    expect(examLine('AP Biology', exam, new Date(2027, 4, 9))).toBe(
      'AP Biology exam has happened · Mon, May 3 2027, afternoon',
    );
  });
});
