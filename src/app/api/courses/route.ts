import { auth } from '@clerk/nextjs/server';
import { z } from 'zod';
import { MAJORS } from '@/lib/majors';
import { FREE_COURSES, PRO_COURSES } from '@/lib/plans';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { getOrCreateProfile } from '@/lib/profile';
import { getAccess, takeQuestion } from '@/lib/usage';
import { planCourse } from '@/lib/course-plan';
import { MaterialsSchema, addMaterials, materialsProblem, savePlan, uniqueNames } from '@/lib/courses';

export const maxDuration = 240;

const Body = z.object({
  major: z.enum(MAJORS),
  title: z.string().trim().min(2).max(120),
  background: z.string().trim().max(1_000).default(''),
  examDate: z.iso.date().nullable().default(null),
  materials: MaterialsSchema.default([]),
});

export async function GET() {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { data, error } = await supabaseAdmin
    .from('courses')
    .select('id, major, title, exam_date')
    .eq('clerk_user_id', userId)
    .order('created_at', { ascending: false });
  if (error) return Response.json({ error: 'Could not load your courses.' }, { status: 500 });
  return Response.json({ courses: data });
}

/** Plan and save a new course. Planning is an AI call, so it counts as one question. */
export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Give the course a name and check the exam date.' }, { status: 400 });
  const { major, title, background, examDate } = parsed.data;
  const materials = uniqueNames(parsed.data.materials);
  const problem = materialsProblem(materials);
  if (problem) return Response.json({ error: problem }, { status: 413 });

  let refund = async () => {};
  let courseId: string | null = null;
  try {
    const access = await getAccess(userId);
    const { data: mine, error } = await supabaseAdmin.from('courses').select('id').eq('clerk_user_id', userId);
    if (error) throw new Error(error.message);
    const limit = access.pro ? PRO_COURSES : FREE_COURSES;
    if (mine.length >= limit) {
      return Response.json(
        { error: access.pro ? `You have ${PRO_COURSES} courses, the most a pass allows. Delete one to add another.` : `The free plan includes ${FREE_COURSES} course. Delete it to start another, or get a study pass for up to ${PRO_COURSES}.` },
        { status: 403 },
      );
    }
    const quota = await takeQuestion(userId);
    if (!quota.allowed) return Response.json({ error: 'You have used today’s questions, and planning a course takes one. Try again after midnight, Riyadh time.' }, { status: 429 });
    refund = quota.refund;

    await getOrCreateProfile().catch((e) => console.error('[courses] profile:', e));
    const fields = { major, title, background, exam_date: examDate };
    const plan = await planCourse(fields, materials);
    const { data: row, error: insErr } = await supabaseAdmin.from('courses').insert({ clerk_user_id: userId, ...fields }).select('id').single();
    if (insErr || !row) throw new Error(insErr?.message);
    courseId = row.id as string;
    await addMaterials(courseId, materials);
    await savePlan(courseId, plan.chapters, [], materials);
    return Response.json({ id: courseId });
  } catch (e) {
    console.error('[courses] create:', e);
    if (courseId) await supabaseAdmin.from('courses').delete().eq('id', courseId);
    await refund();
    return Response.json({ error: 'The course could not be planned. Nothing was used from your daily questions. Try again in a moment.' }, { status: 502 });
  }
}
