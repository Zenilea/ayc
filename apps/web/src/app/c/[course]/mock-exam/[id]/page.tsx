import { notFound } from 'next/navigation';
import { getCourse, getCourseTopics } from '@ayc/content';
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
import { MockExamAccuracy } from '@/components/MockExamAccuracy';
import { MockExamQuestionReview } from '@/components/MockExamQuestionReview';
import { QuestionStem } from '@/components/PracticeItemShared';
import { MockExamGradeRetry } from '@/components/MockExamGradeRetry';
import { MockExamGradeProgress } from '@/components/MockExamGradeProgress';
import {
  formatDuration,
  groupMockQuestionResults,
  hasEnoughQuestions,
  mcqPartScoreCopy,
  mockPartTitle,
} from '@/lib/mock-report';
import {
  criterionFeedbackForAnswer,
  formatCriterionResult,
  formatPointScore,
} from '@/lib/frq-format';
import { frqDisplayLabel } from '@/lib/frq-label';
import { mockFrqAnswerStatus } from '@ayc/db';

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
  // This server rendered report needs one request time to classify stale grades.
  // eslint-disable-next-line react-hooks/purity -- The report must compare pending grades with the current time.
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
  const partResults = exam.examPlan.map((part) => {
    const title = mockPartTitle(part.id);
    const sectionTitle = part.section === 'mcq' ? 'Section I' : 'Section II';
    if (part.section === 'mcq') {
      const score = scoreAnswers(
        part.questionIds,
        exam.answers,
        bank.byId,
        course,
      );
      const answered = Object.values(score.byQuestion).filter(
        (result) => result.answered,
      ).length;
      return {
        label: title ? `${sectionTitle} · ${title}` : sectionTitle,
        score: mcqPartScoreCopy(answered, score.total, score.correct),
      };
    }
    const grades = part.questionIds.flatMap((questionId) => {
      const grade = exam.frqGrades[questionId];
      return grade?.status === 'graded' ? [grade] : [];
    });
    const points = grades.reduce((sum, grade) => sum + grade.total, 0);
    const max = grades.reduce((sum, grade) => sum + grade.max, 0);
    return {
      label: title ? `${sectionTitle} · ${title}` : sectionTitle,
      score:
        grades.length === part.questionIds.length
          ? formatPointScore(points, max)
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
              ? formatPointScore(frqPoints, frqTotal)
              : answeredCount === 0
                ? 'FRQ grading is in progress. No score estimate is available yet.'
                : 'MCQ-only estimate until grading is complete'}
          </p>
          <ol className="space-y-4">
            {frqRows.map(({ questionId, question, grade }, frqIndex) => (
              <li
                key={questionId}
                className="rounded-panel border border-line bg-paper p-5"
              >
                <h3 className="font-semibold">
                  {frqDisplayLabel(
                    question?.kind === 'frq' ? question.frqType : undefined,
                    question?.kind === 'frq'
                      ? question.rubric.reduce(
                          (sum, criterion) => sum + criterion.points,
                          0,
                        )
                      : grade?.status === 'graded'
                        ? grade.max
                        : 0,
                  )}
                </h3>
                {question && (
                  <div className="mt-2">
                    <QuestionStem
                      stem={question.stem}
                      label={`free-response question ${frqIndex + 1}`}
                    />
                  </div>
                )}
                <p className="mt-3 whitespace-pre-wrap text-sm">
                  {exam.frqAnswers[questionId] || 'No answer was submitted.'}
                </p>
                {grade?.status === 'graded' ? (
                  <>
                    <p className="mt-4 font-semibold">
                      {formatPointScore(grade.total, grade.max)}
                    </p>
                    <ul className="mt-3 space-y-3">
                      {grade.criteria.map((criterion, criterionIndex) => {
                        const result = formatCriterionResult(
                          question?.kind === 'frq'
                            ? (question.rubric[criterionIndex]?.criterion ??
                                'Criterion')
                            : 'Criterion',
                          criterion.awarded,
                          criterion.max,
                        );
                        const feedback = criterionFeedbackForAnswer(
                          mockFrqAnswerStatus(
                            exam.frqAnswers[questionId] ?? '',
                          ),
                          criterion.feedback,
                        );
                        return (
                          <li
                            key={criterionIndex}
                            className="rounded-control bg-soft p-3"
                          >
                            <p className="font-semibold">
                              {result.heading}: {result.score}
                            </p>
                            {feedback && (
                              <p className="mt-1 text-sm text-muted">
                                {feedback}
                              </p>
                            )}
                          </li>
                        );
                      })}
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
      <MockExamAccuracy
        slug={slug}
        kind={exam.kind}
        unit={exam.unit}
        units={units}
        topics={topics}
        weakestTopic={weakestTopic}
        mostAnsweredTopic={mostAnsweredTopic}
        answeredCount={answeredCount}
      />
      <MockExamQuestionReview
        questionIds={exam.questionIds}
        examId={exam.id}
        answers={exam.answers}
        byId={bank.byId}
        stimuli={bank.stimuli}
      />
    </article>
  );
}
