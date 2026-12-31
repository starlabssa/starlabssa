'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import MaterialPicker from '@/components/MaterialPicker';
import { daysUntil, type Course, type Material } from '@/lib/course-types';
import { MAJORS, type Major } from '@/lib/majors';

type State = 'loading' | 'signed-out' | 'error' | 'ready';
const field = 'w-full border border-neutral-300 px-4 py-3 text-base bg-white focus:outline-none focus:border-[#0a1628]';

export default function CoursesPage() {
  const router = useRouter();
  const [state, setState] = useState<State>('loading');
  const [courses, setCourses] = useState<Pick<Course, 'id' | 'major' | 'title' | 'exam_date'>[]>([]);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [major, setMajor] = useState<Major>('engineering');
  const [background, setBackground] = useState('');
  const [examDate, setExamDate] = useState('');
  const [materials, setMaterials] = useState<Material[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/courses')
      .then(async (r) => {
        if (r.status === 401) return setState('signed-out');
        if (!r.ok) return setState('error');
        const { courses } = await r.json();
        setCourses(courses);
        setOpen(courses.length === 0);
        setState('ready');
      })
      .catch(() => setState('error'));
  }, []);

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/courses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, major, background, examDate: examDate || null, materials }),
      });
      const data = await r.json().catch(() => null);
      if (r.ok && data?.id) return router.push(`/tutor/courses/${data.id}`); // stay busy until the hub opens
      setError(data?.error ?? 'The course could not be planned. Try again in a moment.');
    } catch {
      setError('The connection dropped. Check your internet and try again.');
    }
    setBusy(false);
  }

  return (
    <>
      <Link href="/tutor" className="text-sm text-neutral-600 hover:text-black underline underline-offset-4">Back to the tutor</Link>
      <h1 className="font-serif text-4xl lg:text-6xl leading-[1.02] mt-6 mb-5">My courses</h1>
      <p className="text-neutral-600 text-lg leading-relaxed max-w-2xl mb-12">
        Add your syllabus, notes and past exams. The tutor turns them into chapters, starting with the basics you need, and plans around your exam.
      </p>

      {state === 'loading' && <p className="text-neutral-600">Loading your courses…</p>}
      {state === 'error' && <p role="alert">Your courses could not be loaded. Refresh the page to try again.</p>}
      {state === 'signed-out' && (
        <div className="border border-neutral-300 p-8 max-w-xl">
          <p className="mb-5">Sign in to build a course and keep your progress.</p>
          <Link href="/sign-in" className="inline-block bg-[#0a1628] text-white px-5 py-3 text-sm hover:opacity-90">Sign in</Link>
        </div>
      )}

      {state === 'ready' && (
        <>
          {courses.length > 0 && (
            <ul className="border-t border-neutral-300 mb-10">
              {courses.map((c) => {
                const d = c.exam_date ? daysUntil(c.exam_date) : null;
                return (
                  <li key={c.id} className="border-b border-neutral-300">
                    <Link href={`/tutor/courses/${c.id}`} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-5 hover:bg-neutral-50 px-2">
                      <span dir="auto" className="font-serif text-2xl">{c.title}</span>
                      <span className="text-sm text-neutral-600">{d === null ? 'No exam date' : d > 0 ? `Exam in ${d} ${d === 1 ? 'day' : 'days'}` : d === 0 ? 'Exam today' : 'Exam passed'}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}

          {!open ? (
            <button type="button" onClick={() => setOpen(true)} className="bg-[#0a1628] text-white px-5 py-3 text-sm hover:opacity-90">New course</button>
          ) : (
            <form onSubmit={create} className="max-w-2xl space-y-7">
              <h2 className="font-serif text-2xl">New course</h2>
              <label className="block">
                <span className="block text-sm mb-2">Course name</span>
                <input required minLength={2} maxLength={120} dir="auto" value={title} disabled={busy} onChange={(e) => setTitle(e.target.value)} placeholder="Linear Algebra and Differential Equations" className={field} />
              </label>
              <div className="grid sm:grid-cols-2 gap-6">
                <label className="block">
                  <span className="block text-sm mb-2">Tutor</span>
                  <select value={major} disabled={busy} onChange={(e) => setMajor(e.target.value as Major)} className={`${field} h-[50px]`}>
                    {MAJORS.map((m) => <option key={m} value={m}>{m[0].toUpperCase() + m.slice(1)}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="block text-sm mb-2">Exam date (optional)</span>
                  <input type="date" value={examDate} disabled={busy} onChange={(e) => setExamDate(e.target.value)} className={`${field} h-[50px]`} />
                </label>
              </div>
              <label className="block">
                <span className="block text-sm mb-2">What do you already know? (optional)</span>
                <textarea rows={3} maxLength={1000} dir="auto" value={background} disabled={busy} onChange={(e) => setBackground(e.target.value)} placeholder="I took calculus two years ago and forgot most of it" className={field} />
              </label>
              <div>
                <p className="text-sm mb-2">Course files (optional, but the chapters fit your class better with them)</p>
                <MaterialPicker value={materials} onChange={setMaterials} disabled={busy} />
              </div>
              {error && <p role="alert" className="border border-neutral-300 bg-neutral-50 px-4 py-3 text-sm">{error}</p>}
              <div className="flex flex-wrap items-center gap-4">
                <button type="submit" disabled={busy} className="bg-[#0a1628] text-white px-6 py-3 text-sm hover:opacity-90 disabled:opacity-60">
                  {busy ? 'Planning your chapters…' : 'Build my course'}
                </button>
                <span className="text-sm text-neutral-600">{busy ? 'This can take up to a minute. Keep this page open.' : 'Uses one of today’s questions.'}</span>
              </div>
            </form>
          )}
        </>
      )}
    </>
  );
}
