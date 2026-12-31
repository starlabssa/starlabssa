import { auth } from '@clerk/nextjs/server';
import { z } from 'zod';
import { STATUSES } from '@/lib/course-types';
import { getOwnedChapter } from '@/lib/courses';
import { supabaseAdmin } from '@/lib/supabase-admin';

type Ctx = { params: Promise<{ id: string }> };

async function owned(ctx: Ctx) {
  const { userId } = await auth();
  if (!userId) return { fail: Response.json({ error: 'Unauthorized' }, { status: 401 }) };
  const { id } = await ctx.params;
  const found = z.uuid().safeParse(id).success ? await getOwnedChapter(userId, id) : null;
  return found ? { found } : { fail: Response.json({ error: 'Chapter not found' }, { status: 404 }) };
}

export async function GET(_req: Request, ctx: Ctx) {
  const { found, fail } = await owned(ctx);
  if (!found) return fail;
  const { data, error } = await supabaseAdmin
    .from('conversations')
    .select('id, major, title, created_at, updated_at, chapter_id')
    .eq('chapter_id', found.chapter.id)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return Response.json({ error: 'Could not load the chapter.' }, { status: 500 });
  return Response.json({ ...found, conversation: data });
}

export async function PATCH(req: Request, ctx: Ctx) {
  const { found, fail } = await owned(ctx);
  if (!found) return fail;
  const body = z.object({ status: z.enum(STATUSES) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'Invalid request' }, { status: 400 });
  const { error } = await supabaseAdmin.from('chapters').update({ status: body.data.status }).eq('id', found.chapter.id);
  return error ? Response.json({ error: 'Could not save.' }, { status: 500 }) : Response.json({ ok: true });
}
