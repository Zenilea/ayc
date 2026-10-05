import { describe, expect, it } from 'vitest';
import { CourseSchema, QuestionSchema, TopicSchema } from '../src/schema.js';
const exam = { date: '2027-05-03', session: 'afternoon', sourceUrl: 'https://apcentral.collegeboard.org/exam-administration-ordering-scores/exam-dates' };
const mockExam = { mcqCount: 60, minutes: 90, sourceUrl: 'https://apcentral.collegeboard.org/courses/ap-biology/exam' };
const course = { slug: 'biology', title: 'AP Biology', accent: 'green', exam, mockExam, units: [] };
describe('content schemas', () => {
  it('rejects a missing or malformed exam date', () => {
    expect(CourseSchema.safeParse({ ...course, exam: undefined }).success).toBe(false);
    for (const date of ['2027-5-3', '2027-02-30', '2027-13-01', 'May 3 2027', '']) {
      expect(CourseSchema.safeParse({ ...course, exam: { ...exam, date } }).success, date).toBe(false);
    }
    expect(CourseSchema.safeParse({ ...course, exam: { ...exam, session: 'evening' } }).success).toBe(false);
    expect(CourseSchema.safeParse({ ...course, exam: { ...exam, sourceUrl: 'nope' } }).success).toBe(false);
    expect(CourseSchema.safeParse(course).success).toBe(true);
  });
  it('accepts a course and rejects invalid accent', () => {
    expect(CourseSchema.safeParse({slug:'biology',title:'AP Biology',accent:'green',exam,mockExam,units:[{number:1,title:'Chemistry'}]}).success).toBe(true);
    expect(CourseSchema.safeParse({slug:'biology',title:'AP Biology',accent:'red',exam,mockExam,units:[]}).success).toBe(false);
  });
  it('rejects invalid mock exam formats', () => {
    for (const invalid of [
      { ...mockExam, mcqCount: 0 },
      { ...mockExam, minutes: -1 },
      { ...mockExam, sourceUrl: 'not-a-url' },
    ]) {
      expect(CourseSchema.safeParse({ ...course, mockExam: invalid }).success).toBe(false);
    }
  });
  it('accepts topic and question records', () => {
    expect(TopicSchema.safeParse({id:'1.2',title:'Topic',objectives:[],cedUrl:'https://example.com',keyIdeas:[],videos:[],practice:{official:[]}}).success).toBe(true);
    expect(QuestionSchema.safeParse({id:'q1',topicId:'1.2',kind:'mcq',stem:'Which?',difficulty:2,source:'generated'}).success).toBe(true);
  });
});
