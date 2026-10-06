import { getCourseTopics, unitOf, type Course, type Topic } from '@ayc/content';
import { progressFor } from '@ayc/db';
import { courseTopicProgress, type TopicProgress } from '@/lib/progress';
import { selectFlashcardQueue, type FlashcardQueue } from '@/lib/flashcards';
import type { PlanTopic } from '@/lib/plan';

export type StudyFlashcard = NonNullable<Topic['flashcards']>[number] & {
  topicId: string;
};

export type CourseStudyState = {
  topics: PlanTopic[];
  progress: TopicProgress[];
  flashcardQueue: FlashcardQueue<StudyFlashcard>;
};

/** Load the content, topic progress, and flashcard queue shared by Home and Plan. */
export async function loadStudyState(
  user: { id: string },
  course: Course,
  now = new Date(),
): Promise<CourseStudyState> {
  const contentTopics = await getCourseTopics(course);
  const cards = getStudyFlashcards(contentTopics);
  const [progress, savedCards] = await Promise.all([
    courseTopicProgress(course, user.id, contentTopics),
    cards.length
      ? progressFor(
          user.id,
          course.slug,
          cards.map((card) => card.id),
        )
      : Promise.resolve([]),
  ]);
  const progressByTopic = new Map(progress.map((item) => [item.topicId, item]));
  const planTopics = contentTopics.map((topic) => {
    const unit = unitOf(topic.id);
    const topicProgress = progressByTopic.get(topic.id);
    return {
      id: topic.id,
      title: topic.title,
      unit,
      unitTitle: course.units.find((item) => item.number === unit)?.title ?? '',
      started: topicProgress?.started ?? false,
      mastery: topicProgress?.mastery ?? 0,
    };
  });
  const started = new Set(
    progress.filter((item) => item.started).map((item) => item.topicId),
  );
  return {
    topics: planTopics,
    progress,
    flashcardQueue: selectFlashcardQueue(cards, savedCards, started, now),
  };
}

function getStudyFlashcards(topics: readonly Topic[]): StudyFlashcard[] {
  return topics.flatMap((topic) =>
    (topic.flashcards ?? []).map((card) => ({ ...card, topicId: topic.id })),
  );
}
