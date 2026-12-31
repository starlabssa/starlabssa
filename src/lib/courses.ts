import 'server-only';
import { z } from 'zod';
import { supabaseAdmin } from './supabase-admin';
import { MATERIAL_KINDS, MAX_COURSE_CHARS, MAX_MATERIAL_CHARS, MAX_MATERIALS, isLesson, type Chapter, type Course, type Material } from './course-types';
import { cleanText } from './materials';
import type { PlannedChapter } from './course-plan';

export const MaterialsSchema = z
  .array(
    z.object({
      kind: z.enum(MATERIAL_KINDS),
      name: z.string().trim().min(1).max(200),
      content: z.string().min(1).max(MAX_MATERIAL_CHARS).transform(cleanText),
    }),
  )
  .max(MAX_MATERIALS)
  .transform((list) => list.filter((m) => m.content));

/** Names link chapters to files, so two files may not share one. */
export function uniqueNames(incoming: Material[], taken: string[] = []): Material[] {
  const used = new Set(taken);
  return incoming.map((m) => {
    let name = m.name;
    for (let n = 2; used.has(name); n++) name = `${m.name} (${n})`;
    used.add(name);
    return { ...m, name };
  });
}

/** Null when the files fit. */
export function materialsProblem(all: Material[]): string | null {
  if (all.length > MAX_MATERIALS) return `A course can hold ${MAX_MATERIALS} files.`;
  if (all.reduce((n, m) => n + m.content.length, 0) > MAX_COURSE_CHARS) return 'That is too much text for one course. Leave out the longest file, or upload only the chapters you need.';
  return null;
}

function must<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error || r.data === null) throw new Error(r.error?.message ?? 'no row');
  return r.data as NonNullable<T>;
}

export async function getOwnedCourse(userId: string, id: string): Promise<Course | null> {
  const { data, error } = await supabaseAdmin
    .from('courses')
    .select('id, major, title, background, exam_date')
    .eq('id', id)
    .eq('clerk_user_id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as Course | null;
}

export async function getOwnedChapter(userId: string, id: string): Promise<{ course: Course; chapter: Chapter } | null> {
  const { data, error } = await supabaseAdmin.from('chapters').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const course = await getOwnedCourse(userId, data.course_id);
  return course ? { course, chapter: data as Chapter } : null;
}

export const getChapters = async (courseId: string) =>
  must(await supabaseAdmin.from('chapters').select('*').eq('course_id', courseId).order('position', { ascending: true })) as Chapter[];

export const getMaterials = async (courseId: string) =>
  must(await supabaseAdmin.from('course_materials').select('kind, name, content').eq('course_id', courseId).order('created_at', { ascending: true })) as Material[];

export async function addMaterials(courseId: string, materials: Material[]) {
  for (const m of materials) must(await supabaseAdmin.from('course_materials').insert({ course_id: courseId, ...m }).select('id').single());
}

/** Write a plan. Existing chapters keep their progress and chat; none are ever deleted here. */
export async function savePlan(courseId: string, planned: PlannedChapter[], existing: Chapter[], materials: Material[]) {
  const kept = new Set<string>();
  let position = 0;
  for (const { id, ...fields } of planned) {
    const row = { ...fields, position: position++ };
    if (id && !kept.has(id)) {
      kept.add(id);
      must(await supabaseAdmin.from('chapters').update(row).eq('id', id).select('id').single());
    } else {
      must(await supabaseAdmin.from('chapters').insert({ ...row, course_id: courseId, kind: position === 1 && !existing.length ? 'refresher' : 'chapter' }).select('id').single());
    }
  }
  for (const c of existing.filter((c) => isLesson(c) && !kept.has(c.id))) {
    must(await supabaseAdmin.from('chapters').update({ position: position++ }).eq('id', c.id).select('id').single());
  }

  const extra = (kind: Chapter['kind'], title: string, summary: string, at: number, sources: string[] = []) =>
    supabaseAdmin.from('chapters').insert({ course_id: courseId, kind, title, summary, position: at, sources }).select('id').single().then(must);
  if (!existing.length) {
    await extra('diagnostic', 'Diagnostic', 'Eight quick problems that show which chapters to spend time on.', 100);
    await extra('workshop', 'Final exam workshop', 'Mixed exam-style problems, marked, with weak spots listed by chapter.', 300);
  }
  const reviewed = new Set(existing.filter((c) => c.kind === 'past_exam').flatMap((c) => c.sources));
  let at = 200 + reviewed.size;
  for (const m of materials.filter((m) => m.kind === 'exam' && !reviewed.has(m.name))) {
    await extra('past_exam', `Review: ${m.name}`.slice(0, 120), 'Work through it question by question and see what it really tested.', at++, [m.name]);
  }
}
