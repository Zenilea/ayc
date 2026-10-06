'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { TutorChat } from '@/components/TutorChat';
import {
  tutorThreadResponseSchema,
  tutorThreadsResponseSchema,
} from '@/lib/api-schemas';

export type TutorTopicChoice = {
  id: string;
  title: string;
};
export type TutorCourseChoice = {
  slug: string;
  title: string;
  topics: TutorTopicChoice[];
};
type ThreadChoice = {
  id: string;
  course: string;
  topicId: string;
  title: string;
  updatedAt: string;
};
type ThreadData = {
  thread: { id: string; course: string; topicId: string; mode: string };
  turns: Array<{ role: 'user' | 'assistant'; content: string }>;
};

export function TutorPageClient({ courses }: { courses: TutorCourseChoice[] }) {
  const firstCourse = courses[0];
  const [courseSlug, setCourseSlug] = useState(firstCourse?.slug ?? '');
  const [topicId, setTopicId] = useState(firstCourse?.topics[0]?.id ?? '');
  const [threads, setThreads] = useState<ThreadChoice[]>([]);
  const [selected, setSelected] = useState<ThreadData | null>(null);
  const [loading, setLoading] = useState(false);
  const [chatRevision, setChatRevision] = useState(0);
  const course = courses.find((item) => item.slug === courseSlug);
  const topic = course?.topics.find((item) => item.id === topicId);
  const choicesById = useMemo(
    () => new Map(courses.map((item) => [item.slug, item])),
    [courses],
  );

  const refreshThreads = useCallback(async () => {
    const response = await fetch('/api/tutor/threads');
    if (!response.ok) return;
    const body = tutorThreadsResponseSchema.parse(await response.json());
    setThreads(body.threads);
  }, []);

  useEffect(() => {
    let disposed = false;
    void fetch('/api/tutor/threads')
      .then(async (response) => {
        if (!response.ok) return null;
        return tutorThreadsResponseSchema.parse(await response.json());
      })
      .then((body) => {
        if (body && !disposed) setThreads(body.threads);
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
    };
  }, []);

  function resetConversation() {
    setSelected(null);
    setChatRevision((revision) => revision + 1);
  }

  function selectCourse(nextCourse: string) {
    const nextTopic = courses.find((item) => item.slug === nextCourse)
      ?.topics[0];
    setCourseSlug(nextCourse);
    setTopicId(nextTopic?.id ?? '');
    resetConversation();
  }

  function selectTopic(nextTopic: string) {
    setTopicId(nextTopic);
    resetConversation();
  }

  async function selectThread(thread: ThreadChoice) {
    setLoading(true);
    try {
      const response = await fetch(
        `/api/tutor/threads?threadId=${encodeURIComponent(thread.id)}`,
      );
      if (!response.ok) return;
      const data = tutorThreadResponseSchema.parse(await response.json());
      setCourseSlug(data.thread.course);
      setTopicId(data.thread.topicId);
      setSelected(data);
    } finally {
      setLoading(false);
    }
  }

  const onThreadId = useCallback(() => {
    void refreshThreads();
  }, [refreshThreads]);

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-8">
        <h1 className="font-display text-4xl font-extrabold">Tutor</h1>
        <p className="mt-3 max-w-2xl leading-7 text-muted">
          Choose a course and topic, then ask a question. Your conversations
          stay here so you can return to them later.
        </p>
      </header>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section
          className="min-w-0 rounded-card border border-line bg-paper p-6"
          aria-label="Tutor workspace"
        >
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <label
                  htmlFor="tutor-course"
                  className="mb-1 block text-sm font-semibold"
                >
                  Course
                </label>
                <select
                  id="tutor-course"
                  value={courseSlug}
                  onChange={(event) => selectCourse(event.target.value)}
                  className="min-h-11 w-full min-w-0 rounded-control border border-line bg-paper px-3 text-sm"
                >
                  {courses.map((item) => (
                    <option key={item.slug} value={item.slug}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label
                  htmlFor="tutor-topic"
                  className="mb-1 block text-sm font-semibold"
                >
                  Topic
                </label>
                <select
                  id="tutor-topic"
                  value={topicId}
                  onChange={(event) => selectTopic(event.target.value)}
                  className="min-h-11 w-full min-w-0 rounded-control border border-line bg-paper px-3 text-sm"
                >
                  {course ? (
                    <optgroup label={course.title}>
                      {course.topics.map((topicChoice) => (
                        <option key={topicChoice.id} value={topicChoice.id}>
                          {topicChoice.id}: {topicChoice.title}
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                </select>
                {topic ? (
                  <p
                    data-testid="selected-topic-title"
                    className="mt-1 break-words text-xs leading-5 text-muted"
                  >
                    {topic.title}
                  </p>
                ) : null}
              </div>
            </div>
            <Button
              variant="secondary"
              type="button"
              onClick={() => {
                setSelected(null);
                setChatRevision((revision) => revision + 1);
              }}
              className="min-h-11 rounded-control border border-line px-4 text-sm font-semibold hover:border-ink"
            >
              New chat
            </Button>
          </div>
          {loading ? (
            <p role="status" className="py-8 text-center text-sm text-muted">
              Loading conversation…
            </p>
          ) : course && topic ? (
            <TutorChat
              key={`${course.slug}/${topic.id}/${selected?.thread.id ?? 'new'}/${chatRevision}`}
              course={course.slug}
              topicId={topic.id}
              topicTitle={topic.title}
              initialThreadId={selected?.thread.id ?? null}
              initialTurns={selected?.turns ?? []}
              onThreadId={onThreadId}
            />
          ) : (
            <p className="text-sm text-muted">
              There are no topics available yet.
            </p>
          )}
        </section>
        <aside aria-labelledby="thread-history-heading">
          <h2
            id="thread-history-heading"
            className="mb-3 font-display text-xl font-extrabold"
          >
            Your chats
          </h2>
          {threads.length === 0 ? (
            <p className="text-sm leading-6 text-muted">
              Your conversations will appear here.
            </p>
          ) : (
            <ul className="space-y-2">
              {threads.map((thread) => {
                const threadCourse = choicesById.get(thread.course);
                const threadTopic = threadCourse?.topics.find(
                  (item) => item.id === thread.topicId,
                );
                return (
                  <li key={thread.id}>
                    <Button
                      variant="secondary"
                      type="button"
                      onClick={() => void selectThread(thread)}
                      aria-current={
                        selected?.thread.id === thread.id ? 'true' : undefined
                      }
                      className="w-full rounded-panel border border-line bg-paper p-3 text-left hover:border-ink"
                    >
                      <span className="block line-clamp-2 text-sm font-semibold">
                        {thread.title}
                      </span>
                      <span className="mt-1 block text-xs text-muted">
                        {threadCourse?.title ?? thread.course} ·{' '}
                        {threadTopic?.title ?? `Topic ${thread.topicId}`}
                      </span>
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
