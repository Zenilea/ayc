import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCourse } from '@ayc/content';
import { Badge } from '@/components/ui/badge';
export const dynamic = 'force-dynamic';
export default async function CoursePage({ params }: { params: Promise<{course:string}> }) { const {course:slug}=await params; const course=await getCourse(slug); if(!course) notFound(); return <><p className="mb-3 font-semibold" style={{color:`var(--${course.slug})`}}>Course</p><h1 className="mb-7 text-3xl font-bold">{course.title}</h1><ol className="space-y-3">{course.units.map((unit)=><li key={unit.number}><Link className="flex min-h-16 items-center gap-4 rounded-2xl border border-slate-200 bg-white px-5 hover:border-slate-300" href={`/c/${course.slug}/u/${unit.number}`}><span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100 font-semibold">{unit.number}</span><span className="flex-1 font-medium">{unit.title}</span>{unit.examWeight&&<Badge>{unit.examWeight}</Badge>}</Link></li>)}</ol></>; }
