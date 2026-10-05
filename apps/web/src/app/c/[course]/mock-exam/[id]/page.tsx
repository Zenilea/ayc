import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getCourse } from '@ayc/content';
import { ensureUser, mockExamById } from '@ayc/db';
import { identity } from '@/lib/auth';
import { loadMockBank, mockExamExpired } from '@/lib/mock-exam';
import { finishMockExam } from '@/lib/mock-exam-submit';

export const dynamic = 'force-dynamic';
export default async function MockExamReportPage({ params }: { params: Promise<{ course: string; id: string }> }) {
  const { course: slug, id } = await params;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) notFound();
  const course = await getCourse(slug);
  if (!course) notFound();
  const user = await ensureUser(await identity());
  let exam = await mockExamById(user.id, id);
  if (exam && exam.course === slug && !exam.submittedAt && mockExamExpired(exam.deadlineAt)) {
    await finishMockExam(user.id, exam);
    exam = await mockExamById(user.id, id);
  }
  if (!exam || exam.course !== slug || !exam.submittedAt || exam.correct === null) notFound();
  const bank = await loadMockBank(slug);
  if (!bank) notFound();
  const percent = Math.round(exam.correct * 100 / exam.total);
  const ratio = exam.correct / exam.total;
  const estimate = ratio >= 0.75 ? 5 : ratio >= 0.60 ? 4 : ratio >= 0.45 ? 3 : ratio >= 0.30 ? 2 : 1;
  const elapsed = Math.max(0, Math.min(new Date(exam.submittedAt).getTime(), new Date(exam.deadlineAt).getTime()) - new Date(exam.startedAt).getTime());
  const byUnit = new Map<number, { correct: number; total: number }>();
  for (const questionId of exam.questionIds) {
    const question = bank.byId.get(questionId);
    if (!question) continue;
    const unit = Number(question.topicId.split('.')[0]);
    const score = byUnit.get(unit) ?? { correct: 0, total: 0 };
    score.total++; if (exam.answers[questionId] === question.answer) score.correct++;
    byUnit.set(unit, score);
  }
  const units = [...byUnit].map(([number, score]) => ({ number, ...score, percent: score.total ? Math.round(score.correct * 100 / score.total) : 0, unit: course.units.find((item) => item.number === number)! })).sort((a, b) => a.percent - b.percent || a.number - b.number);
  return <article className={`course-${slug}`}>
    <Link href={`/c/${slug}`} className="mb-5 inline-flex min-h-11 items-center underline">Back to {course.title}</Link>
    <h1 className="font-display text-3xl font-extrabold">Mock exam report</h1>
    <section className="mt-5 rounded-panel border border-line bg-paper p-5 shadow-card"><p className="text-2xl font-extrabold">{exam.correct} of {exam.total} correct · {percent}%</p><p className="mt-2">Estimated AP score: {estimate} out of 5</p><p className="mt-2 text-sm leading-6 text-muted">This is an estimate from the multiple-choice section only. Free response is not included, and College Board scaling changes by year.</p><p className="mt-2 text-sm text-muted">Time used: {Math.floor(elapsed / 60000)} minutes {Math.floor((elapsed % 60000) / 1000)} seconds</p></section>
    <section className="mt-8"><h2 className="mb-4 font-display text-2xl font-extrabold">Accuracy by unit</h2><ul className="space-y-3">{units.map(({ number, unit, correct, total, percent: unitPercent }) => <li key={number} className="flex flex-wrap justify-between gap-2 rounded-panel border border-line bg-paper p-4"><Link href={`/c/${slug}/u/${number}`} className="font-semibold underline">Unit {number}: {unit.title}</Link><span>{correct}/{total} · {unitPercent}%</span></li>)}</ul></section>
    <section className="mt-8"><h2 className="mb-4 font-display text-2xl font-extrabold">Question review</h2><ol className="space-y-4">{exam.questionIds.map((id, index) => {
      const question = bank.byId.get(id); if (!question?.options) return null;
      const selected = exam.answers[id];
      return <li key={id} className="rounded-panel border border-line bg-paper p-5"><p className="font-semibold">Question {index + 1}: {question.stem}</p><p className="mt-3">Your answer: {selected ? `${selected}. ${question.options.find((option) => option.key === selected)?.text}` : 'Unanswered'}</p><p className="mt-1">Answer: {question.answer}. {question.options.find((option) => option.key === question.answer)?.text}</p><ul className="mt-3 space-y-2 text-sm text-muted">{question.options.map((option) => <li key={option.key}><span className="font-semibold">{option.key}:</span> {option.rationale}</li>)}</ul></li>;
    })}</ol></section>
  </article>;
}
