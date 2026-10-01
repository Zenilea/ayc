import { notFound } from 'next/navigation';
import { getCourse, getTopic, getUnit } from '@ayc/content';
export const dynamic = 'force-dynamic';
export default async function PracticePage({params}:{params:Promise<{course:string;unit:string;topic:string}>}) { const {course:slug,unit:rawUnit,topic:id}=await params; const course=await getCourse(slug); const unit=course&&await getUnit(course,Number(rawUnit)); const topic=course&&await getTopic(course,id); if(!course||!unit||!topic||Number(id.split('.')[0])!==unit.number) notFound(); return <><p className="text-sm text-slate-600">{course.title} · {topic.id}</p><h1 className="mb-5 mt-2 text-3xl font-bold">Practice · {topic.title}</h1><div className="rounded-3xl bg-white p-6 text-slate-600">Practice questions are coming soon.</div></>; }
