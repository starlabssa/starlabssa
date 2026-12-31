import type { Major } from './majors';

export const MATERIAL_KINDS = ['syllabus', 'notes', 'exam'] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];
export const MATERIAL_LABELS: Record<MaterialKind, string> = {
  syllabus: 'Syllabus',
  notes: 'Notes or textbook',
  exam: 'Past exam or quiz',
};

export const MAX_MATERIALS = 12;
/** Characters of text. One page of notes is about 2,000. */
export const MAX_MATERIAL_CHARS = 150_000;
export const MAX_COURSE_CHARS = 300_000;

export type ChapterKind = 'refresher' | 'chapter' | 'diagnostic' | 'past_exam' | 'workshop';
export const STATUSES = ['todo', 'doing', 'done'] as const;
export type ChapterStatus = (typeof STATUSES)[number];

export type Course = { id: string; major: Major; title: string; background: string; exam_date: string | null };
export type Chapter = {
  id: string;
  course_id: string;
  kind: ChapterKind;
  position: number;
  title: string;
  summary: string;
  topics: string[];
  sources: string[];
  likely_on_exam: boolean;
  status: ChapterStatus;
};
export type Material = { kind: MaterialKind; name: string; content: string };

export const isLesson = (c: Pick<Chapter, 'kind'>) => c.kind === 'refresher' || c.kind === 'chapter';

/** Whole days from today (Riyadh) to a yyyy-mm-dd date. Negative once it has passed. */
export function daysUntil(date: string, now = new Date()): number {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(now);
  return Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
}
