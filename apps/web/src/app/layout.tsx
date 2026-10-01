import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';
export const metadata: Metadata = { title: 'AYC — Ace Your Classes', description: 'A friendly place to study AP courses.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body><header className="border-b border-slate-200 bg-white"><div className="mx-auto flex min-h-16 max-w-5xl items-center px-5"><Link href="/" className="rounded-xl text-2xl font-black tracking-tight text-slate-900">AYC</Link></div></header><main className="mx-auto min-h-[75vh] max-w-5xl px-5 py-10">{children}</main><footer className="border-t border-slate-200 px-5 py-7 text-center text-xs text-slate-500">AP® is a trademark registered by the College Board, which is not affiliated with, and does not endorse, this site.</footer></body></html>; }
