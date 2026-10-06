import {
  getCourseTopics,
  getQuestionBank,
  loadCourses,
  type Course,
  type Topic,
} from '@ayc/content';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@ayc/content', () => ({
  getCourseTopics: vi.fn(),
  getQuestionBank: vi.fn(),
  loadCourses: vi.fn(),
  unitOf: vi.fn(() => 1),
}));

const course = {
  slug: 'biology',
  title: 'AP Biology',
  units: [{ number: 1, title: 'Chemistry of Life' }],
} as Course;

function topic(id: string, title: string): Topic {
  return {
    id,
    title,
    objectives: [],
    cedUrl: 'https://example.com',
    keyIdeas: [],
    lesson: {
      explanation: 'Lesson explanation',
      example: { prompt: 'Example prompt', solution: 'Example solution' },
    },
    videos: [],
    practice: { official: [] },
    flashcards: [
      { id: `${id}-card`, front: `${title} card`, back: 'Card back' },
    ],
  };
}

function mockContent(content: { topics: Topic[] }) {
  vi.mocked(loadCourses).mockResolvedValue([course]);
  vi.mocked(getCourseTopics).mockImplementation(async () => content.topics);
  vi.mocked(getQuestionBank).mockResolvedValue(undefined);
}

describe('search index caching', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubEnv('NODE_ENV', 'development');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('rebuilds from content data in development without duplicate topic entries', async () => {
    const content = { topics: [topic('1.1', 'Water'), topic('1.2', 'Carbon')] };
    mockContent(content);
    const { getSearchIndex } = await import('./search');

    const firstIndex = await getSearchIndex();
    expect(
      firstIndex
        .filter((entry) => entry.kind === 'lesson')
        .map((entry) => entry.href),
    ).toEqual(['/c/biology/u/1/t/1.1', '/c/biology/u/1/t/1.2']);
    expect(
      firstIndex
        .filter((entry) => entry.kind === 'flashcard')
        .map((entry) => entry.href),
    ).toEqual([
      '/c/biology/u/1/t/1.1/flashcards',
      '/c/biology/u/1/t/1.2/flashcards',
    ]);

    content.topics = [topic('1.1', 'Water and Change'), topic('1.2', 'Carbon')];
    const refreshedIndex = await getSearchIndex();
    expect(
      refreshedIndex.some((entry) => entry.title === 'Water and Change'),
    ).toBe(true);
    expect(loadCourses).toHaveBeenCalledTimes(2);
  });

  it('builds the index once in production', async () => {
    mockContent({ topics: [topic('1.1', 'Water')] });
    vi.stubEnv('NODE_ENV', 'production');
    const { getSearchIndex } = await import('./search');

    const firstIndex = await getSearchIndex();
    const secondIndex = await getSearchIndex();

    expect(secondIndex).toBe(firstIndex);
    expect(loadCourses).toHaveBeenCalledTimes(1);
  });
});
