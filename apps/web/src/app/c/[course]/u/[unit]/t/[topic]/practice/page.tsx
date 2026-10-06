import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  getCourse,
  getQuestions,
  getStimuli,
  getTopic,
  getTopics,
  getUnit,
  unitOf,
} from '@ayc/content';
import { ensureUser, getFrqGrade, latestAttempts } from '@ayc/db';
import { identity } from '@/lib/auth';
import { revealFor } from '@/lib/practice-questions';
import type { ResumedAnswer } from '@/lib/practice-types';
import { PracticeShell } from '@/components/PracticeShell';
import { Breadcrumbs } from '@/components/Breadcrumbs';

export const dynamic = 'force-dynamic';

export default async function PracticePage({
  params,
}: {
  params: Promise<{ course: string; unit: string; topic: string }>;
}) {
  const { course: slug, unit: rawUnit, topic: id } = await params;
  const course = await getCourse(slug);
  const unit = course && (await getUnit(course, Number(rawUnit)));
  const topic = course && (await getTopic(course, id));
  if (!course || !unit || !topic || unitOf(id) !== unit.number) notFound();
  const questions = await getQuestions(course, topic.id);
  const stimuli = await getStimuli(course);
  const unitTopics = await getTopics(course, unit.number);
  const topicIndex = unitTopics.findIndex((item) => item.id === topic.id);
  const nextTopic = unitTopics[topicIndex + 1];
  // Read the student's own history so a reload shows what they already answered
  // instead of resetting the set to blank.
  const user = await ensureUser(await identity());
  const attempts = await latestAttempts(user.id, course.slug, topic.id);
  const attemptsWithGrade = await Promise.all(
    attempts.map(async (attempt) => ({
      ...attempt,
      grade:
        attempt.correct === null
          ? await getFrqGrade(user.id, attempt.attemptId)
          : null,
      answerTruncated: attempt.answer.length > 8000,
    })),
  );
  const questionById = new Map(
    questions.map((question) => [question.id, question]),
  );
  const resumed: ResumedAnswer[] = attemptsWithGrade.flatMap(
    (attempt): ResumedAnswer[] => {
      const question = questionById.get(attempt.questionId);
      const reveal = question
        ? revealFor(question, attempt.correct, attempt.attemptId, attempt.grade)
        : null;
      if (!reveal) return [];
      const answer = { questionId: attempt.questionId, answer: attempt.answer };
      if (reveal.kind === 'frq')
        return [
          {
            ...answer,
            reveal: { ...reveal, answerTruncated: attempt.answerTruncated },
          },
        ];
      return [{ ...answer, reveal }];
    },
  );
  return (
    <div className={`course-${course.slug} mx-auto max-w-5xl`}>
      <Breadcrumbs
        items={[
          { label: 'Courses', href: '/' },
          { label: course.title, href: `/c/${slug}` },
          {
            label: `Unit ${unit.number}: ${unit.title}`,
            href: `/c/${slug}/u/${unit.number}`,
          },
          {
            label: `${topic.id} ${topic.title}`,
            href: `/c/${slug}/u/${unit.number}/t/${topic.id}`,
          },
          { label: 'Practice' },
        ]}
      />
      <header className="mb-8">
        <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
          Practice · {topic.title}
        </h1>
        <p className="mt-3 max-w-2xl leading-7 text-muted">
          Work through the questions, check each explanation, then move on to
          another topic.
        </p>
      </header>
      {nextTopic && (
        <p className="mt-6">
          <Link
            className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2"
            href={`/c/${slug}/u/${unit.number}/t/${nextTopic.id}`}
          >
            Next topic: {nextTopic.title} →
          </Link>
        </p>
      )}
      <PracticeShell
        topic={topic}
        course={course.slug}
        unitNumber={unit.number}
        questions={questions}
        stimuli={stimuli}
        resumed={resumed}
      />
    </div>
  );
}
