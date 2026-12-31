'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import MaterialPicker from '@/components/MaterialPicker';
import { MATERIAL_LABELS, daysUntil, isLesson, type Chapter, type Course, type Material } from '@/lib/course-types';

type Hub = { course: Course; chapters: Chapter[]; materials: Pick<Material, 'kind' | 'name'>[] };
const STATUS = { todo: 'Not started', doing: 'In progress', done: 'Done' } as const;

export default function CourseHub({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [hub, setHub] = useState<Hub | null>(null);
  const [problem, setProblem] = useState('');
  const [adding, setAdding] = useState(false);
  const [files, setFiles] = useState<Material[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    const r = await fetch(`/api/courses/${id}`).catch(() => null);
    if (r?.ok) setHub(await r.json());
    else setProblem(r?.status === 401 ? 'Sign in to open this course.' : r?.status === 404 ? 'This course does not exist, or it belongs to another account.' : 'The course could not be loaded. Refresh the page to try again.');
  }, [id]);
  useEffect(() => {
    window.scrollTo(0, 0); // arriving from the bottom of the long set-up form
    void load();
  }, [load]);

  if (!hub) {
    return problem ? (
      <div role="alert">
        <p className="mb-5">{problem}</p>
        <Link href="/tutor/courses" className="underline underline-offset-4">My courses</Link>
      </div>
    ) : (
      <p className="text-neutral-600">Loading your course…</p>
    );
  }

  const { course, chapters, materials } = hub;
  const lessons = chapters.filter(isLesson);
  const exams = chapters.filter((c) => !isLesson(c));
  const done = lessons.filter((c) => c.status === 'done').length;
  const next = lessons.find((c) => c.status === 'doing') ?? lessons.find((c) => c.status === 'todo');
  const days = course.exam_date ? daysUntil(course.exam_date) : null;

  async function addFiles() {
    setBusy(true);
    setNote('');
    try {
      const r = await fetch(`/api/courses/${id}/materials`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ materials: files }) });
      const data = await r.json().catch(() => null);
      setNote(r.ok ? data.changes : (data?.error ?? 'Your files could not be added. Try again in a moment.'));
      if (r.ok) {
        setFiles([]);
        setAdding(false);
        await load();
      }
    } catch {
      setNote('The connection dropped. Refresh the page to see whether your files were added.');
    }
    setBusy(false);
  }

  async function setDate(examDate: string | null) {
    const r = await fetch(`/api/courses/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ examDate }) }).catch(() => null);
    if (r?.ok) setHub((h) => h && { ...h, course: { ...h.course, exam_date: examDate } });
    else setNote('The exam date could not be saved.');
  }

  async function remove() {
    if (!window.confirm('Delete this course, its files, and every chapter chat? This cannot be undone.')) return;
    const r = await fetch(`/api/courses/${id}`, { method: 'DELETE' }).catch(() => null);
    if (r?.ok) router.push('/tutor/courses');
    else setNote('The course could not be deleted. Try again in a moment.');
  }

  return (
    <>
      <Link href="/tutor/courses" className="text-sm text-neutral-600 hover:text-black underline underline-offset-4">My courses</Link>
      <h1 dir="auto" className="font-serif text-4xl lg:text-6xl leading-[1.02] mt-6 mb-6 text-balance">{course.title}</h1>

      <div className="flex flex-wrap items-center gap-x-8 gap-y-3 text-sm text-neutral-700 mb-4">
        <span>{done} of {lessons.length} chapters done</span>
        {days !== null && <span>{days > 0 ? `${days} ${days === 1 ? 'day' : 'days'} to your exam` : days === 0 ? 'Your exam is today' : 'Your exam date has passed'}</span>}
        <label className="flex items-center gap-2">
          Exam date
          <input type="date" value={course.exam_date ?? ''} onChange={(e) => void setDate(e.target.value || null)} className="border border-neutral-300 bg-white px-2 py-1.5" />
        </label>
      </div>
      <div className="h-1.5 bg-neutral-200 mb-10" aria-hidden="true">
        <div className="h-full bg-[#0a1628]" style={{ width: `${(100 * done) / Math.max(1, lessons.length)}%` }} />
      </div>

      {note && <p role="status" dir="auto" className="border border-neutral-300 bg-neutral-50 px-5 py-4 text-sm mb-10">{note}</p>}

      {next && (
        <Link href={`/tutor/chapter/${next.id}`} className="inline-block bg-[#0a1628] text-white px-6 py-3 text-sm hover:opacity-90 mb-12">
          {next.status === 'doing' ? 'Continue' : 'Start'}: <span dir="auto">{next.title}</span>
        </Link>
      )}

      <h2 className="font-serif text-2xl mb-5">Chapters</h2>
      <ol className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-px bg-neutral-300 border border-neutral-300 mb-14">
        {lessons.map((c, i) => <Tile key={c.id} c={c} number={i} />)}
      </ol>

      <h2 className="font-serif text-2xl mb-5">Exam prep</h2>
      <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-px bg-neutral-300 border border-neutral-300 mb-14">
        {exams.map((c) => <Tile key={c.id} c={c} />)}
      </ul>

      <h2 className="font-serif text-2xl mb-5">Course files</h2>
      {materials.length ? (
        <ul className="border-t border-neutral-200 mb-6 max-w-2xl">
          {materials.map((m) => (
            <li key={m.name} className="flex justify-between gap-6 border-b border-neutral-200 py-3 text-sm">
              <span dir="auto" className="min-w-0 break-words">{m.name}</span>
              <span className="text-neutral-600 shrink-0">{MATERIAL_LABELS[m.kind]}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-neutral-600 mb-6 max-w-2xl">No files yet, so these chapters follow a standard course. Add your syllabus or notes to match your class.</p>
      )}
      {adding ? (
        <div className="max-w-2xl space-y-6">
          <MaterialPicker value={files} onChange={setFiles} disabled={busy} />
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" disabled={busy || !files.length} onClick={() => void addFiles()} className="bg-[#0a1628] text-white px-6 py-3 text-sm hover:opacity-90 disabled:opacity-50">
              {busy ? 'Updating your chapters…' : 'Add to course'}
            </button>
            <span className="text-sm text-neutral-600">{busy ? 'This can take up to a minute.' : 'Uses one of today’s questions. Your progress is kept.'}</span>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="border border-[#0a1628] text-[#0a1628] px-5 py-3 text-sm hover:bg-neutral-50">Add course files</button>
      )}

      <div className="mt-20 pt-6 border-t border-neutral-200">
        <button type="button" onClick={() => void remove()} className="text-sm text-neutral-600 underline underline-offset-4 hover:text-black">Delete this course</button>
      </div>
    </>
  );
}

function Tile({ c, number }: { c: Chapter; number?: number }) {
  return (
    <li className="bg-white">
      <Link href={`/tutor/chapter/${c.id}`} className={`h-full p-7 flex flex-col hover:bg-neutral-50 focus-visible:outline-2 focus-visible:-outline-offset-2 outline-[#0a1628] ${c.status === 'done' ? 'bg-neutral-50' : ''}`}>
        <span className="flex justify-between gap-4 text-xs text-neutral-600 mb-4">
          <span>{number === undefined ? '' : `Chapter ${number}`}</span>
          <span className={c.status === 'todo' ? '' : 'text-[#0a1628] font-semibold'}>{STATUS[c.status]}</span>
        </span>
        <span dir="auto" className="font-serif text-xl leading-snug mb-2">{c.title}</span>
        <span dir="auto" className="text-sm text-neutral-700 leading-relaxed flex-1">{c.summary}</span>
        {c.likely_on_exam && <span className="text-xs font-semibold text-[#0a1628] mt-4">Likely on the exam</span>}
        {c.sources.length > 0 && isLesson(c) && <span dir="auto" className="text-xs text-neutral-600 mt-4 break-words">From: {c.sources.join(', ')}</span>}
      </Link>
    </li>
  );
}
