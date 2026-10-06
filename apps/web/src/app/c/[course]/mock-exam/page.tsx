import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCourse, type Course } from '@ayc/content';
import { activeMockExam, ensureUser, listMockExams } from '@ayc/db';
import { identity } from '@/lib/auth';
import {
  compositeApEstimate,
  estimateApScore,
  loadMockBank,
  safeExamPayload,
  safeFrqPayload,
  scoreAnswers,
  mockExamSpec,
} from '@/lib/mock-exam';
import {
  advanceExpiredSection,
  hasNextMockExamPart,
  nextMockExamPart,
  nextSectionPartIndex,
  sectionPartIndex,
} from '@/lib/mock-exam-sections';
import {
  MockExamLauncher,
  PracticeTestLauncher,
} from '@/components/MockExamLauncher';
import { MockExamTaker } from '@/components/MockExamTaker';
import { Breadcrumbs, type BreadcrumbItem } from '@/components/Breadcrumbs';

export const dynamic = 'force-dynamic';

type MockExamKind = 'mock' | 'unit' | 'challenge';

function examPartLabel(
  parts: Array<{
    id: string;
    calculator?: 'none' | 'required';
    slots?: { frqType: string }[];
  }>,
  index: number,
  section: string,
) {
  const part = parts[index];
  if (!part || !/^part-[a-z]$/.test(part.id)) return section;
  const letter = part.id.slice(-1).toUpperCase();
  const calculator =
    part.calculator === 'none' ||
    part.slots?.some((slot) => slot.frqType === 'no-calculator')
      ? ': no calculator'
      : part.calculator === 'required' ||
          part.slots?.some((slot) => slot.frqType === 'calculator-active')
        ? ': calculator required'
        : '';
  return `${section}, Part ${letter}${calculator}`;
}

function mockExamCrumbs(
  course: Course,
  kind: MockExamKind,
  unitNumber?: number,
): BreadcrumbItem[] {
  const items: BreadcrumbItem[] = [
    { label: 'Courses', href: '/' },
    { label: course.title, href: `/c/${course.slug}` },
  ];
  if (kind === 'unit' && unitNumber) {
    const unit = course.units.find((item) => item.number === unitNumber);
    items.push({
      label: `Unit ${unitNumber}: ${unit?.title ?? `Unit ${unitNumber}`}`,
      href: `/c/${course.slug}/u/${unitNumber}`,
    });
  }
  items.push({
    label:
      kind === 'mock'
        ? 'Mock exam'
        : kind === 'unit'
          ? `Unit ${unitNumber} test`
          : 'Course challenge',
  });
  return items;
}

function historyHref(
  course: string,
  id: string,
  submittedAt: Date | null,
  kind: string,
  unit: number | null,
) {
  if (submittedAt) return `/c/${course}/mock-exam/${id}`;
  if (kind === 'unit') return `/c/${course}/mock-exam?kind=unit&unit=${unit}`;
  if (kind === 'challenge') return `/c/${course}/mock-exam?kind=challenge`;
  return `/c/${course}/mock-exam`;
}

export default async function MockExamPage({
  params,
  searchParams,
}: {
  params: Promise<{ course: string }>;
  searchParams: Promise<{ kind?: string; unit?: string }>;
}) {
  const { course: slug } = await params;
  const course = await getCourse(slug);
  if (!course) notFound();
  const user = await ensureUser(await identity());
  const query = await searchParams;
  const kind =
    query.kind === 'unit' || query.kind === 'challenge' ? query.kind : 'mock';
  const unitNumber =
    kind === 'unit' && /^\d+$/.test(query.unit ?? '')
      ? Number(query.unit)
      : undefined;
  const history = await listMockExams(user.id, slug);
  if (
    kind === 'unit' &&
    (!unitNumber || !course.units.some((unit) => unit.number === unitNumber))
  )
    notFound();
  const foundActive = await activeMockExam(user.id, slug, undefined, {
    kind,
    ...(unitNumber ? { unit: unitNumber } : {}),
  });
  const active = foundActive
    ? await advanceExpiredSection(foundActive)
    : undefined;
  const bank = await loadMockBank(slug);
  if (!bank) notFound();
  if (active) {
    const activePlanPart = active.examPlan[active.partIndex];
    const activeQuestionIds = activePlanPart?.questionIds ?? active.questionIds;
    const activeFrqIds = activePlanPart?.questionIds ?? active.frqQuestionIds;
    const sectionParts =
      active.section === 'frq'
        ? course.mockExam.sectionII.parts
        : course.mockExam.sectionI.parts;
    const nextPlanPart = nextMockExamPart(active);
    const currentPartIndex = sectionPartIndex(
      active.partIndex,
      active.section,
      course.mockExam.sectionI.parts.length,
    );
    const nextPartIndex = nextSectionPartIndex(
      active.partIndex,
      active.section,
      course.mockExam.sectionI.parts.length,
    );
    return (
      <div className={`course-${slug}`}>
        <Breadcrumbs items={mockExamCrumbs(course, kind, unitNumber)} />
        <h1 className="mb-6 font-display text-3xl font-extrabold sm:text-4xl">
          {kind === 'mock'
            ? `${course.title} mock exam`
            : kind === 'unit'
              ? `Unit ${unitNumber} test`
              : `${course.title} course challenge`}
        </h1>
        <MockExamTaker
          key={`${active.id}:${active.partIndex}`}
          course={slug}
          exam={{
            id: active.id,
            kind: active.kind,
            questions: safeExamPayload(
              activeQuestionIds,
              active.id,
              bank.byId,
              bank.stimuli,
            ),
            frqQuestions: safeFrqPayload(activeFrqIds, bank.byId),
            section: active.section === 'frq' ? 'frq' : 'mcq',
            frqAnswers: active.frqAnswers,
            frqAnswerSequences: active.frqAnswerSequences,
            frqDeadlineAt: active.frqDeadlineAt,
            answers: active.answers,
            answerSequences: active.answerSequences,
            flags: active.flags,
            deadlineAt: active.deadlineAt,
            startedAt: active.startedAt,
            serverNow: new Date().toISOString(),
            partLabel:
              active.section === 'frq'
                ? examPartLabel(sectionParts, currentPartIndex, 'Section II')
                : examPartLabel(sectionParts, currentPartIndex, 'Section I'),
            partIndex: active.partIndex,
            hasNextPart: hasNextMockExamPart(active),
            hasNextInSection: nextPlanPart?.section === active.section,
            nextPartLabel: nextPlanPart
              ? nextPlanPart.section === 'frq'
                ? examPartLabel(
                    course.mockExam.sectionII.parts,
                    nextPartIndex,
                    'Section II',
                  )
                : examPartLabel(
                    course.mockExam.sectionI.parts,
                    nextPartIndex,
                    'Section I',
                  )
              : undefined,
          }}
        />
      </div>
    );
  }
  if (kind !== 'mock') {
    return (
      <div className={`course-${slug}`}>
        <Breadcrumbs items={mockExamCrumbs(course, kind, unitNumber)} />
        <h1 className="mb-6 font-display text-3xl font-extrabold sm:text-4xl">
          {kind === 'unit'
            ? `Unit ${unitNumber} test`
            : `${course.title} course challenge`}
        </h1>
        <PracticeTestLauncher
          course={slug}
          kind={kind}
          unit={unitNumber}
          title={kind === 'unit' ? 'unit test' : 'course challenge'}
          count={kind === 'unit' ? 15 : 30}
        />
      </div>
    );
  }
  const fullSpec = mockExamSpec(course, 'full');
  const halfSpec = mockExamSpec(course, 'half');
  const counts = { full: fullSpec.mcqCount, half: halfSpec.mcqCount };
  const minutes = {
    full: fullSpec.totalMinutes,
    half: halfSpec.totalMinutes,
  };
  const frqCounts = { full: fullSpec.frqCount, half: halfSpec.frqCount };
  return (
    <div className={`course-${slug}`}>
      <Breadcrumbs items={mockExamCrumbs(course, kind, unitNumber)} />
      <h1 className="mb-6 font-display text-3xl font-extrabold sm:text-4xl">
        Prepare for {course.title}
      </h1>
      <MockExamLauncher
        course={slug}
        counts={counts}
        frqCounts={frqCounts}
        minutes={minutes}
        sourceUrl={course.mockExam.sourceUrl}
      />
      {history.length > 0 && (
        <section className="mt-8" aria-labelledby="exam-history-heading">
          <h2
            id="exam-history-heading"
            className="mb-3 font-display text-2xl font-extrabold"
          >
            Recent exams
          </h2>
          <ul className="divide-y divide-line rounded-panel border border-line bg-paper px-4">
            {history.slice(0, 5).map((exam) => {
              const score = exam.submittedAt
                ? (exam.correct ??
                  scoreAnswers(
                    exam.questionIds,
                    exam.answers,
                    bank.byId,
                    course,
                  ).correct)
                : null;
              const gradedFrqs = exam.frqQuestionIds
                .map((id) => exam.frqGrades[id])
                .filter((grade) => grade?.status === 'graded');
              const frqMax = gradedFrqs.reduce(
                (sum, grade) => sum + grade.max,
                0,
              );
              const frqPoints = gradedFrqs.reduce(
                (sum, grade) => sum + grade.total,
                0,
              );
              const allFrqsGraded =
                exam.frqQuestionIds.length > 0 &&
                gradedFrqs.length === exam.frqQuestionIds.length;
              const estimate =
                exam.kind === 'mock' && score !== null
                  ? allFrqsGraded && frqMax > 0
                    ? compositeApEstimate(
                        course,
                        score / exam.total,
                        frqPoints / frqMax,
                      )
                    : estimateApScore(course, score / exam.total)
                  : null;
              return (
                <li
                  key={exam.id}
                  className="flex min-h-12 flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div>
                    {exam.kind === 'unit'
                      ? `Unit ${exam.unit} test`
                      : exam.kind === 'challenge'
                        ? 'Course challenge'
                        : `${exam.length === 'full' ? 'Full-length' : 'Half-length'} mock: Section I + Section II`}{' '}
                    <p className="mt-1 text-sm text-muted">
                      {new Date(exam.startedAt).toLocaleDateString()}
                      {score !== null && (
                        <>
                          {' '}
                          · {score} of {exam.total} correct
                        </>
                      )}
                      {estimate !== null && (
                        <>
                          {' '}
                          · {allFrqsGraded ? 'Composite' : 'MCQ-only'} AP
                          estimate {estimate} out of 5
                        </>
                      )}
                    </p>
                  </div>
                  <Link
                    className="font-semibold underline"
                    href={historyHref(
                      slug,
                      exam.id,
                      exam.submittedAt,
                      exam.kind,
                      exam.unit,
                    )}
                  >
                    {exam.submittedAt ? 'View report' : 'Resume'}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
