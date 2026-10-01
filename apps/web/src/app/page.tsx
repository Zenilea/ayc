import Link from 'next/link';
import { loadCourses } from '@ayc/content';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { accents } from '@/lib/course-view';
export const dynamic = 'force-dynamic';
export default async function HomePage() { const courses = await loadCourses(); return <><section className="mb-10"><p className="mb-3 font-semibold text-teal-700">Your next study session starts here</p><h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Ace Your Classes</h1><p className="mt-4 max-w-xl text-lg text-slate-600">A clear, calm place to work through your AP courses, one unit at a time.</p></section><section aria-label="AP courses" className="grid gap-5 sm:grid-cols-2">{courses.map((course)=><Link key={course.slug} href={`/c/${course.slug}`}><Card className="h-full transition hover:-translate-y-0.5 hover:shadow-md"><CardHeader><span className="mb-2 h-2 w-16 rounded-full" style={{backgroundColor:accents[course.slug]}}/><CardTitle>{course.title}</CardTitle><CardDescription>{course.units.length} units</CardDescription></CardHeader></Card></Link>)}</section></>; }
