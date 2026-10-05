import { notFound } from 'next/navigation';
import { getCourse } from '@ayc/content';
import { activeMockExam, ensureUser } from '@ayc/db';
import { identity } from '@/lib/auth';
import { loadMockBank, mockExamExpired, safeExamPayload } from '@/lib/mock-exam';
import { finishMockExam } from '@/lib/mock-exam-submit';
import { MockExamLauncher, MockExamTaker } from '@/components/MockExam';

export const dynamic = 'force-dynamic';
export default async function MockExamPage({ params }: { params: Promise<{ course: string }> }) {
  const { course: slug } = await params;
  const course = await getCourse(slug);
  if (!course) notFound();
  const user = await ensureUser(await identity());
  let active = await activeMockExam(user.id, slug);
  if (active && mockExamExpired(active.deadlineAt)) {
    await finishMockExam(user.id, active);
    active = await activeMockExam(user.id, slug);
  }
  const bank = await loadMockBank(slug);
  if (!bank) notFound();
  if (active) {
    return <div className={`course-${slug}`}><h1 className="mb-6 font-display text-3xl font-extrabold">{course.title} mock exam</h1><MockExamTaker course={slug} exam={{ id: active.id, questions: safeExamPayload(active.questionIds, bank.byId) as never, answers: active.answers, deadlineAt: active.deadlineAt, startedAt: active.startedAt, serverNow: new Date().toISOString() }} /></div>;
  }
  const counts = { full: course.mockExam.mcqCount, half: Math.ceil(course.mockExam.mcqCount / 2) };
  const minutes = { full: course.mockExam.minutes, half: Math.ceil(course.mockExam.minutes / 2) };
  return <div className={`course-${slug}`}><h1 className="mb-6 font-display text-3xl font-extrabold">Prepare for {course.title}</h1><MockExamLauncher course={slug} title={course.title} counts={counts} minutes={minutes} sourceUrl={course.mockExam.sourceUrl} /></div>;
}
