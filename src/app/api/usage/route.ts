import { auth } from '@clerk/nextjs/server';
import { getAccess } from '@/lib/usage';
import { billingEnabled } from '@/lib/tap';

export async function GET() {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const a = await getAccess(userId);
  return Response.json({ pro: a.pro, remaining: Math.max(0, a.limit - a.used), billing: billingEnabled() });
}
