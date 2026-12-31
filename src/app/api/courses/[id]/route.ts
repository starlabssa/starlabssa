import { auth } from '@clerk/nextjs/server';
import { z } from 'zod';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { getChapters, getOwnedCourse } from '@/lib/courses';

type Ctx = { params: Promise<{ id: string }> };
const notFound = () => Response.json({ error: 'Course not found' }, { status: 404 });

async function owned(ctx: Ctx) {
  const { userId } = await auth();
  if (!userId) return { fail: Response.json({ error: 'Unauthorized' }, { status: 401 }) };
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return { fail: notFound() };
  const course = await getOwnedCourse(userId, id);
  return course ? { course } : { fail: notFound() };
}

export async function GET(_req: Request, ctx: Ctx) {
  const { course, fail } = await owned(ctx);
  if (!course) return fail;
  const [chapters, materials] = await Promise.all([
    getChapters(course.id),
    supabaseAdmin.from('course_materials').select('kind, name').eq('course_id', course.id).order('created_at', { ascending: true }),
  ]);
  return Response.json({ course, chapters, materials: materials.data ?? [] });
}

export async function PATCH(req: Request, ctx: Ctx) {
  const { course, fail } = await owned(ctx);
  if (!course) return fail;
  const body = z.object({ examDate: z.iso.date().nullable() }).safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'That is not a valid date.' }, { status: 400 });
  const { error } = await supabaseAdmin.from('courses').update({ exam_date: body.data.examDate }).eq('id', course.id);
  return error ? Response.json({ error: 'Could not save the date.' }, { status: 500 }) : Response.json({ ok: true });
}

/** Removes the course, its files, chapters and chapter chats. */
export async function DELETE(_req: Request, ctx: Ctx) {
  const { course, fail } = await owned(ctx);
  if (!course) return fail;
  const { error } = await supabaseAdmin.from('courses').delete().eq('id', course.id);
  return error ? Response.json({ error: 'Could not delete the course.' }, { status: 500 }) : Response.json({ ok: true });
}
