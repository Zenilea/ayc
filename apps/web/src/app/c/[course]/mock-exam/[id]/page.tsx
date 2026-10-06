import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getCourse, getTopics } from '@ayc/content';
import { ensureUser, mockExamById } from '@ayc/db';
import { identity } from '@/lib/auth';
import {
  estimateApScore,
  compositeApEstimate,
  loadMockBank,
  mockExamExpired,
  scoreAnswers,
} from '@/lib/mock-exam';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Button } from '@/components/ui/button';
import { MockExamGradeRetry } from '@/components/MockExamGradeRetry';
import { MockExamGradeProgress } from '@/components/MockExamGradeProgress';
import { formatDuration, hasEnoughQuestions } from '@/lib/mock-report';

export const dynamic = 'force-dynamic';
export default async function MockExamReportPage({
  params,
}: {
  params: Promise<{ course: string; id: string }>;
}) {
  const { course: slug, id } = await params;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) notFound();
  const course = await getCourse(slug);
  if (!course) notFound();
  const user = await ensureUser(await identity());
  const exam = await mockExamById(user.id, id);
  if (
    exam &&
    exam.course === slug &&
    !exam.submittedAt &&
    mockExamExpired(exam.deadlineAt)
  )
    notFound();
  if (!exam || exam.course !== slug || !exam.submittedAt) notFound();
  const bank = await loadMockBank(slug);
  if (!bank) notFound();
  const correct =
    exam.correct ??
    scoreAnswers(exam.questionIds, exam.answers, bank.byId, course).correct;
  const percent = Math.round((correct * 100) / exam.total);
  const ratio = correct / exam.total;
  const estimate = estimateApScore(course, ratio);
  const frqRows = exam.frqQuestionIds.map((questionId) => {
    const question = bank.byId.get(questionId);
    const grade = exam.frqGrades[questionId];
    return { questionId, question, grade };
  });
  const frqComplete = frqRows.every((row) => row.grade?.status === 'graded');
  const reportNow = Date.now();
  const pendingGrades = frqRows.flatMap(({ grade }) =>
    grade?.status === 'pending' && grade.pendingAt ? [grade.pendingAt] : [],
  );
  const freshPendingGrades = pendingGrades.filter(
    (pendingAt) => reportNow - Date.parse(pendingAt) < 180_000,
  );
  const frqPoints = frqRows.reduce(
    (sum, row) => sum + (row.grade?.total ?? 0),
    0,
  );
  const frqTotal = frqRows.reduce((sum, row) => sum + (row.grade?.max ?? 0), 0);
  const compositeEstimate =
    frqComplete && frqTotal > 0
      ? compositeApEstimate(course, ratio, frqPoints / frqTotal)
      : estimate;
  const elapsed = exam.deadlineAt
    ? Math.max(
        0,
        Math.min(
          new Date(exam.submittedAt).getTime(),
          new Date(exam.deadlineAt).getTime(),
        ) - new Date(exam.startedAt).getTime(),
      )
    : null;
  const byUnit = new Map<
    number,
    { correct: number; total: number; answered: number }
  >();
  for (const questionId of exam.questionIds) {
    const question = bank.byId.get(questionId);
    if (!question) continue;
    const unit = Number(question.topicId.split('.')[0]);
    const score = byUnit.get(unit) ?? { correct: 0, total: 0, answered: 0 };
    score.total++;
    if (exam.answers[questionId] !== undefined) {
      score.answered++;
      if (exam.answers[questionId] === question.answer) score.correct++;
    }
    byUnit.set(unit, score);
  }
  const units = [...byUnit]
    .map(([number, score]) => ({
      number,
      ...score,
      percent: score.answered
        ? Math.round((score.correct * 100) / score.answered)
        : 0,
      unitTitle:
        course.units.find((item) => item.number === number)?.title ??
        `Unit ${number}`,
    }))
    .sort((a, b) => a.number - b.number);
  const byTopic = new Map<
    string,
    { correct: number; total: number; answered: number }
  >();
  for (const questionId of exam.questionIds) {
    const question = bank.byId.get(questionId);
    if (!question) continue;
    const score = byTopic.get(question.topicId) ?? {
      correct: 0,
      total: 0,
      answered: 0,
    };
    score.total++;
    if (exam.answers[questionId] !== undefined) {
      score.answered++;
      if (exam.answers[questionId] === question.answer) score.correct++;
    }
    byTopic.set(question.topicId, score);
  }
  const unitsWithQuestions = new Set(
    [...byTopic.keys()].map((topicId) => Number(topicId.split('.')[0])),
  );
  const courseTopics = (
    await Promise.all(
      [...unitsWithQuestions].map((unitNumber) =>
        getTopics(course, unitNumber),
      ),
    )
  ).flat();
  const topics = [...byTopic]
    .map(([id, score]) => ({
      id,
      ...score,
      percent: score.answered
        ? Math.round((score.correct * 100) / score.answered)
        : 0,
      topic: courseTopics.find((item) => item.id === id),
    }))
    .sort((a, b) => a.percent - b.percent || a.id.localeCompare(b.id));
  const title =
    exam.kind === 'unit'
      ? `Unit ${exam.unit} test report`
      : exam.kind === 'challenge'
        ? 'Course challenge report'
        : 'Mock exam report';
  const estimableTopics = topics.filter((topic) =>
    hasEnoughQuestions(topic.answered),
  );
  const weakestTopic = [...estimableTopics].sort(
    (a, b) => a.percent - b.percent || a.id.localeCompare(b.id),
  )[0];
  const mostAnsweredTopic = [...topics].sort(
    (a, b) => b.answered - a.answered || a.id.localeCompare(b.id),
  )[0];
  return (
    <article className={`course-${slug}`}>
      <Breadcrumbs
        items={[
          { label: 'Courses', href: '/' },
          { label: course.title, href: `/c/${slug}` },
          ...(exam.kind === 'unit'
            ? [
                {
                  label: `Unit ${exam.unit}: ${
                    course.units.find((unit) => unit.number === exam.unit)
                      ?.title ?? ''
                  }`,
                  href: `/c/${slug}/u/${exam.unit}`,
                },
              ]
            : []),
          { label: 'Exam report' },
        ]}
      />
      <h1 className="font-display text-3xl font-extrabold sm:text-4xl">
        {title}
      </h1>
      <section className="mt-6 rounded-panel border border-line bg-paper p-6 shadow-card">
        <p className="text-2xl font-extrabold">
          {exam.kind === 'mock' ? 'Section I: ' : ''}
          {correct} of {exam.total} correct · {percent}%
        </p>
        {exam.kind === 'mock' && (
          <>
            <p className="mt-2">
              {frqComplete ? 'Composite AP estimate' : 'MCQ-only AP estimate'}:{' '}
              {compositeEstimate} out of 5
            </p>
            <p className="mt-2 text-sm leading-6 text-muted">
              College Board scaling changes by year.
            </p>
          </>
        )}
        {elapsed !== null && (
          <p className="mt-2 text-sm text-muted">
            Time used: {formatDuration(elapsed)}
          </p>
        )}
      </section>
      {exam.kind === 'mock' && (
        <section className="mt-8" aria-labelledby="frq-results-heading">
          <MockExamGradeProgress pendingAt={freshPendingGrades} />
          <h2
            id="frq-results-heading"
            className="mb-4 font-display text-2xl font-extrabold"
          >
            Section II results
          </h2>
          <p className="mb-4 font-semibold">
            {frqComplete
              ? `${frqPoints} of ${frqTotal} points`
              : 'MCQ-only estimate until grading is complete'}
          </p>
          <ol className="space-y-4">
            {frqRows.map(({ questionId, question, grade }, index) => (
              <li
                key={questionId}
                className="rounded-panel border border-line bg-paper p-5"
              >
                <h3 className="font-semibold">FRQ {index + 1}</h3>
                {question && <p className="mt-2">{question.stem}</p>}
                <p className="mt-3 whitespace-pre-wrap text-sm">
                  {exam.frqAnswers[questionId] || 'No response submitted.'}
                </p>
                {grade?.status === 'graded' ? (
                  <>
                    <p className="mt-4 font-semibold">
                      {grade.total} of {grade.max} points
                    </p>
                    <ul className="mt-3 space-y-3">
                      {grade.criteria?.map((criterion, criterionIndex) => (
                        <li
                          key={criterionIndex}
                          className="rounded-control bg-soft p-3"
                        >
                          <p className="font-semibold">
                            {question?.rubric?.[criterionIndex]?.criterion}:{' '}
                            {criterion.awarded} of {criterion.max} points
                          </p>
                          <p className="mt-1 text-sm text-muted">
                            {criterion.feedback}
                          </p>
                        </li>
                      ))}
                    </ul>
                    {grade.summary && (
                      <p className="mt-3 text-sm text-muted">{grade.summary}</p>
                    )}
                  </>
                ) : grade?.status === 'pending' &&
                  grade.pendingAt &&
                  reportNow - Date.parse(grade.pendingAt) < 180_000 ? (
                  <p className="mt-4">Grading Section II...</p>
                ) : (
                  <div className="mt-4">
                    <p className="mb-3">Not graded yet</p>
                    <MockExamGradeRetry
                      examId={exam.id}
                      questionId={questionId}
                    />
                  </div>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
      <section className="mt-8">
        <h2 className="mb-4 font-display text-2xl font-extrabold">
          Accuracy by {exam.kind === 'unit' ? 'topic' : 'unit'}
        </h2>
        <ul className="space-y-3">
          {exam.kind === 'unit'
            ? topics.map(
                ({
                  id,
                  topic,
                  correct,
                  total,
                  answered,
                  percent: topicPercent,
                }) => (
                  <li
                    key={id}
                    className="flex flex-wrap justify-between gap-2 rounded-panel border border-line bg-paper p-4"
                  >
                    <Link
                      href={`/c/${slug}/u/${exam.unit}/t/${id}`}
                      className="font-semibold underline"
                    >
                      {topic?.title ?? `Topic ${id}`}
                    </Link>
                    <span>
                      {correct}/{total} correct
                      {hasEnoughQuestions(answered)
                        ? ` · ${topicPercent}% from ${answered} answers`
                        : ` · ${answered} answered`}
                    </span>
                  </li>
                ),
              )
            : units.map(
                ({
                  number,
                  unitTitle,
                  correct,
                  total,
                  answered,
                  percent: unitPercent,
                }) => (
                  <li
                    key={number}
                    className="flex flex-wrap justify-between gap-2 rounded-panel border border-line bg-paper p-4"
                  >
                    <Link
                      href={`/c/${slug}/u/${number}`}
                      className="font-semibold underline"
                    >
                      Unit {number}: {unitTitle}
                    </Link>
                    <span>
                      {correct}/{total} correct
                      {hasEnoughQuestions(answered)
                        ? ` · ${unitPercent}% from ${answered} answers`
                        : ` · ${answered} answered`}
                    </span>
                  </li>
                ),
              )}
        </ul>
      </section>
      {weakestTopic && (
        <p className="mt-6">
          <Button
            href={`/c/${slug}/u/${weakestTopic.id.split('.')[0]}/t/${weakestTopic.id}/practice`}
          >
            Practise your weakest topic
          </Button>
        </p>
      )}
      {!weakestTopic && mostAnsweredTopic && (
        <p className="mt-6 text-sm text-muted">
          Answer {Math.max(1, 3 - mostAnsweredTopic.answered)} more questions in{' '}
          {mostAnsweredTopic.topic?.title ?? `Topic ${mostAnsweredTopic.id}`} to
          estimate a weakest topic.
        </p>
      )}
      <section className="mt-8">
        <h2 className="mb-4 font-display text-2xl font-extrabold">
          Question review
        </h2>
        <ol className="space-y-4">
          {exam.questionIds.map((id, index) => {
            const question = bank.byId.get(id);
            if (!question?.options) return null;
            const selected = exam.answers[id];
            const resultTone =
              selected === question.answer
                ? 'text-[var(--color-success)]'
                : selected
                  ? 'text-[var(--color-not-yet)]'
                  : 'text-muted';
            return (
              <li
                key={id}
                className="rounded-panel border border-line bg-paper p-5"
              >
                <p className={`mb-2 font-semibold ${resultTone}`}>
                  Question {index + 1} ·{' '}
                  {selected === question.answer
                    ? 'Correct'
                    : selected
                      ? 'Incorrect'
                      : 'Unanswered'}
                </p>
                <p className="font-semibold">{question.stem}</p>
                <p className="mt-3">
                  Your answer:{' '}
                  {selected
                    ? `${selected}. ${question.options.find((option) => option.key === selected)?.text}`
                    : 'Unanswered'}
                </p>
                <p className="mt-1">
                  Answer: {question.answer}.{' '}
                  {
                    question.options.find(
                      (option) => option.key === question.answer,
                    )?.text
                  }
                </p>
                <ul className="mt-3 space-y-2 text-sm text-muted">
                  {question.options.map((option) => (
                    <li key={option.key}>
                      <span className="font-semibold">{option.key}:</span>{' '}
                      {option.rationale}
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ol>
      </section>
    </article>
  );
}
