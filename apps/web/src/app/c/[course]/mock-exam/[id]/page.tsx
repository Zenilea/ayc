import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getCourse, getCourseTopics, unitOf } from '@ayc/content';
import {
  ensureUser,
  FRQ_MOCK_GRADE_STALE_AFTER_MS,
  mockExamById,
} from '@ayc/db';
import { identity } from '@/lib/auth';
import {
  compositeApEstimate,
  loadMockBank,
  scoreAnswers,
} from '@/lib/mock-exam';
import { uuidSchema } from '@/lib/api-schemas';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Button } from '@/components/ui/button';
import { MockExamGradeRetry } from '@/components/MockExamGradeRetry';
import { MockExamGradeProgress } from '@/components/MockExamGradeProgress';
import {
  QuestionStem,
  QuestionStimulus,
} from '@/components/PracticeItemShared';
import {
  formatDuration,
  groupMockQuestionResults,
  hasEnoughQuestions,
} from '@/lib/mock-report';

export const dynamic = 'force-dynamic';
export default async function MockExamReportPage({
  params,
}: {
  params: Promise<{ course: string; id: string }>;
}) {
  const { course: slug, id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const course = await getCourse(slug);
  if (!course) notFound();
  const user = await ensureUser(await identity());
  const exam = await mockExamById(user.id, id);
  if (!exam || exam.course !== slug || !exam.submittedAt) notFound();
  const bank = await loadMockBank(slug);
  if (!bank) notFound();
  const mcqScore = scoreAnswers(
    exam.questionIds,
    exam.answers,
    bank.byId,
    course,
    exam.correct ?? undefined,
  );
  const { correct, percent, ratio, estimatedAp: estimate } = mcqScore;
  const answeredCount = Object.values(mcqScore.byQuestion).filter(
    (result) => result.answered,
  ).length;
  const frqRows = exam.frqQuestionIds.map((questionId) => {
    const question = bank.byId.get(questionId);
    const grade = exam.frqGrades[questionId];
    return { questionId, question, grade };
  });
  const frqComplete = frqRows.every((row) => row.grade?.status === 'graded');
  const reportNow = Date.now();
  const pendingGrades = frqRows.flatMap(({ grade }) =>
    grade?.status === 'pending' ? [grade.pendingAt] : [],
  );
  const freshPendingGrades = pendingGrades.filter(
    (pendingAt) =>
      reportNow - Date.parse(pendingAt) < FRQ_MOCK_GRADE_STALE_AFTER_MS,
  );
  const frqPoints = frqRows.reduce(
    (sum, row) => sum + (row.grade?.status === 'graded' ? row.grade.total : 0),
    0,
  );
  const frqTotal = frqRows.reduce(
    (sum, row) => sum + (row.grade?.status === 'graded' ? row.grade.max : 0),
    0,
  );
  const partResults = exam.examPlan?.map((part) => {
    const title = part.id.startsWith('part-')
      ? `Part ${part.id.slice(-1).toUpperCase()}`
      : part.id === 'section-i'
        ? 'Section I'
        : 'Section II';
    if (part.section === 'mcq') {
      const score = scoreAnswers(
        part.questionIds,
        exam.answers,
        bank.byId,
        course,
      );
      return {
        label: `Section I · ${title}`,
        score: `${score.correct} of ${score.total} correct`,
      };
    }
    const grades = part.questionIds.flatMap((questionId) => {
      const grade = exam.frqGrades[questionId];
      return grade?.status === 'graded' ? [grade] : [];
    });
    const points = grades.reduce((sum, grade) => sum + grade.total, 0);
    const max = grades.reduce((sum, grade) => sum + grade.max, 0);
    return {
      label: `Section II · ${title}`,
      score:
        grades.length === part.questionIds.length
          ? `${points} of ${max} points`
          : `${grades.length} of ${part.questionIds.length} responses graded`,
    };
  });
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
  const grouped = groupMockQuestionResults(
    exam.questionIds,
    bank.byId,
    mcqScore.byQuestion,
  );
  const units = [...grouped.byUnit]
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
  const courseTopics = await getCourseTopics(course);
  const topics = [...grouped.byTopic]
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
          {answeredCount === 0
            ? exam.kind === 'mock'
              ? 'No Section I questions answered.'
              : 'No questions answered.'
            : `${exam.kind === 'mock' ? 'Section I: ' : ''}${correct} of ${exam.total} correct · ${percent}%`}
        </p>
        {exam.kind === 'mock' && (
          <>
            {answeredCount === 0 ? (
              <p className="mt-2">
                No AP estimate is available until you answer questions.
              </p>
            ) : (
              <>
                <p className="mt-2">
                  {frqComplete
                    ? 'Composite AP estimate'
                    : 'MCQ-only AP estimate'}
                  : {compositeEstimate} out of 5
                </p>
                <p className="mt-2 text-sm leading-6 text-muted">
                  College Board scaling changes by year.
                </p>
              </>
            )}
          </>
        )}
        {elapsed !== null && (
          <p className="mt-2 text-sm text-muted">
            Time used: {formatDuration(elapsed)}
          </p>
        )}
      </section>
      {partResults && partResults.length > 0 && (
        <section
          aria-label="Results by section and part"
          className="mt-6 rounded-panel border border-line bg-paper p-6 shadow-card"
        >
          <h2 className="font-display text-xl font-extrabold">
            Results by section and part
          </h2>
          <ul className="mt-3 space-y-2">
            {partResults.map((part) => (
              <li
                key={part.label}
                className="flex flex-wrap justify-between gap-2"
              >
                <span>{part.label}</span>
                <span className="font-semibold">{part.score}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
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
              : answeredCount === 0
                ? 'FRQ grading is in progress. No score estimate is available yet.'
                : 'MCQ-only estimate until grading is complete'}
          </p>
          <ol className="space-y-4">
            {frqRows.map(({ questionId, question, grade }, index) => (
              <li
                key={questionId}
                className="rounded-panel border border-line bg-paper p-5"
              >
                <h3 className="font-semibold">FRQ {index + 1}</h3>
                {question && (
                  <div className="mt-2">
                    <QuestionStem stem={question.stem} />
                  </div>
                )}
                <p className="mt-3 whitespace-pre-wrap text-sm">
                  {exam.frqAnswers[questionId] || 'No response submitted.'}
                </p>
                {grade?.status === 'graded' ? (
                  <>
                    <p className="mt-4 font-semibold">
                      {grade.total} of {grade.max} points
                    </p>
                    <ul className="mt-3 space-y-3">
                      {grade.criteria.map((criterion, criterionIndex) => (
                        <li
                          key={criterionIndex}
                          className="rounded-control bg-soft p-3"
                        >
                          <p className="font-semibold">
                            {question?.kind === 'frq'
                              ? question.rubric[criterionIndex]?.criterion
                              : undefined}
                            : {criterion.awarded} of {criterion.max} points
                          </p>
                          <p className="mt-1 text-sm text-muted">
                            {criterion.feedback}
                          </p>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-3 text-sm text-muted">{grade.summary}</p>
                  </>
                ) : grade?.status === 'pending' &&
                  reportNow - Date.parse(grade.pendingAt) <
                    FRQ_MOCK_GRADE_STALE_AFTER_MS ? (
                  <p className="mt-4">Grading Section II...</p>
                ) : (
                  <div className="mt-4">
                    <p className="mb-3">
                      {grade?.status === 'failed'
                        ? grade.error
                        : 'Not graded yet'}
                    </p>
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
            href={`/c/${slug}/u/${unitOf(weakestTopic.id)}/t/${weakestTopic.id}/practice`}
          >
            Practise your weakest topic
          </Button>
        </p>
      )}
      {!weakestTopic && mostAnsweredTopic && (
        <p className="mt-6 text-sm text-muted">
          {answeredCount === 0
            ? 'You have not answered any questions yet. No topic comparison is available.'
            : `Answer ${Math.max(1, 3 - mostAnsweredTopic.answered)} more questions in ${mostAnsweredTopic.topic?.title ?? `Topic ${mostAnsweredTopic.id}`} to estimate a weakest topic.`}
        </p>
      )}
      <section className="mt-8">
        <h2 className="mb-4 font-display text-2xl font-extrabold">
          Question review
        </h2>
        <ol className="space-y-4">
          {exam.questionIds.map((id, index) => {
            const question = bank.byId.get(id);
            if (!question || question.kind !== 'mcq') return null;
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
                <QuestionStimulus
                  stimulus={bank.stimuli.find(
                    (item) => item.id === question.stimulusId,
                  )}
                />
                <div className="font-semibold">
                  <QuestionStem stem={question.stem} />
                </div>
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
