import { auth } from '@clerk/nextjs/server';
import { z } from 'zod';
import { takeQuestion } from '@/lib/usage';
import { planCourse } from '@/lib/course-plan';
import { MaterialsSchema, addMaterials, getChapters, getMaterials, getOwnedCourse, materialsProblem, savePlan, uniqueNames } from '@/lib/courses';

export const maxDuration = 240;

/** Add files to a course and fit them into its chapters. Counts as one question. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await ctx.params;
  const course = z.uuid().safeParse(id).success ? await getOwnedCourse(userId, id) : null;
  if (!course) return Response.json({ error: 'Course not found' }, { status: 404 });
  const parsed = z.object({ materials: MaterialsSchema }).safeParse(await req.json().catch(() => null));
  if (!parsed.success || !parsed.data.materials.length) return Response.json({ error: 'Add at least one file or some text.' }, { status: 400 });

  let refund = async () => {};
  try {
    const [before, chapters] = await Promise.all([getMaterials(id), getChapters(id)]);
    const added = uniqueNames(parsed.data.materials, before.map((m) => m.name));
    const all = [...before, ...added];
    const problem = materialsProblem(all);
    if (problem) return Response.json({ error: problem }, { status: 413 });
    const quota = await takeQuestion(userId);
    if (!quota.allowed) return Response.json({ error: 'You have used today’s questions, and updating the plan takes one. Try again after midnight, Riyadh time.' }, { status: 429 });
    refund = quota.refund;
    const plan = await planCourse(course, all, chapters);
    await addMaterials(id, added);
    await savePlan(id, plan.chapters, chapters, all);
    return Response.json({ changes: plan.changes || 'Your files were added. The chapters stayed the same.' });
  } catch (e) {
    console.error('[courses] add materials:', e);
    await refund();
    return Response.json({ error: 'Your files could not be added. Try again in a moment.' }, { status: 502 });
  }
}
