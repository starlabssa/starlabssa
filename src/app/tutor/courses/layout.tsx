import SiteHeader from '@/components/SiteHeader';

export const metadata = {
  title: 'My courses — STAR Labs Tutor',
  description: 'Turn your syllabus, notes and past exams into a course you study chapter by chapter with an AI tutor.',
};

export default function CoursesLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-white text-black">
      <SiteHeader />
      <div className="max-w-6xl mx-auto px-6 lg:px-10 py-12 lg:py-16">{children}</div>
    </main>
  );
}
