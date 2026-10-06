import { describe, expect, it } from 'vitest';
import {
  getCourse,
  getCourseTopics,
  getTopic,
  getUnit,
  loadCourses,
  TopicSchema,
  unitOf,
} from '../src/index.js';
describe('content loader', () => {
  it('loads all 31 ordered units', async () => {
    const courses = await loadCourses();
    expect(courses).toHaveLength(4);
    expect(courses.reduce((sum, course) => sum + course.units.length, 0)).toBe(
      31,
    );
    expect(
      courses.find((course) => course.slug === 'physics-1')?.units[0]?.number,
    ).toBe(1);
    expect(await loadCourses()).toBe(courses);
  });
  it('looks up course and unit and returns no missing topic', async () => {
    expect((await getCourse('biology'))?.title).toBe('AP Biology');
    expect((await getUnit('biology', 1))?.title).toBe('Chemistry of Life');
    expect(await getTopic('biology', '99.99')).toBeUndefined();
  });
  it('loads all course topics in unit order and parses their unit number', async () => {
    const topics = await getCourseTopics('biology');
    expect(topics).toHaveLength(60);
    expect(topics[0]?.id).toBe('1.1');
    expect(topics.at(-1)?.id).toBe('8.7');
    expect(unitOf('4.3')).toBe(4);
    expect(Number.isNaN(unitOf('not-a-topic'))).toBe(true);
  });
  it('loads authored flashcards and accepts a topic fixture without cards', async () => {
    const topic = await getTopic('biology', '1.1');
    expect(topic?.flashcards).toHaveLength(6);
    expect(await getTopic('biology', '1.1')).toBe(topic);
    const withoutCards = TopicSchema.parse({
      id: '99.1',
      title: 'Topic without authored cards',
      objectives: [],
      cedUrl: 'https://example.com',
      keyIdeas: [],
      videos: [],
      practice: { official: [] },
    });
    expect(withoutCards.flashcards).toBeUndefined();
  });
});
