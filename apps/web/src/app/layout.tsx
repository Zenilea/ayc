import type { Metadata } from 'next';
import { Inter, Nunito } from 'next/font/google';
import { loadCourses } from '@ayc/content';
import { AppShell } from '@/components/AppShell';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});
const nunito = Nunito({
  subsets: ['latin'],
  variable: '--font-nunito',
  display: 'swap',
});
export const metadata: Metadata = {
  title: 'AYC — Ace Your Classes',
  description: 'A friendly place to study AP courses.',
};
export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const courses = await loadCourses();
  return (
    <html lang="en" className={`${inter.variable} ${nunito.variable}`}>
      <body>
        <AppShell courses={courses}>{children}</AppShell>
      </body>
    </html>
  );
}
