import 'server-only';
import { supabaseAdmin } from './supabase-admin';
import { FREE_DAILY_QUESTIONS, PRO_DAILY_QUESTIONS } from './plans';

const FEATURE = 'tutor';

/** The day in Riyadh, so the limit resets at local midnight. */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());

export type Access = { pro: boolean; proUntil: string | null; limit: number; used: number };

export async function getAccess(userId: string): Promise<Access> {
  const [profile, usage] = await Promise.all([
    supabaseAdmin.from('profiles').select('*').eq('clerk_user_id', userId).maybeSingle(),
    supabaseAdmin
      .from('usage')
      .select('prompt_count')
      .eq('clerk_user_id', userId)
      .eq('feature', FEATURE)
      .eq('usage_date', today())
      .maybeSingle(),
  ]);
  if (profile.error || usage.error) throw new Error(profile.error?.message ?? usage.error?.message);
  const proUntil: string | null = profile.data?.pro_until ?? null;
  const pro = proUntil !== null && new Date(proUntil) > new Date();
  return {
    pro,
    proUntil,
    limit: pro ? PRO_DAILY_QUESTIONS : FREE_DAILY_QUESTIONS,
    used: usage.data?.prompt_count ?? 0,
  };
}

/** Take one question from today's allowance. `refund` returns it if the answer fails. */
export async function takeQuestion(userId: string) {
  const access = await getAccess(userId);
  const day = today();
  const { data, error } = await supabaseAdmin.rpc('consume_prompt', {
    p_user: userId,
    p_feature: FEATURE,
    p_day: day,
    p_limit: access.limit,
  });
  if (error) throw new Error(`consume_prompt: ${error.message}`);
  const allowed = (data as number) >= 0;
  return {
    allowed,
    pro: access.pro,
    remaining: allowed ? access.limit - (data as number) : 0,
    refund: async () => {
      if (!allowed) return;
      const r = await supabaseAdmin.rpc('refund_prompt', { p_user: userId, p_feature: FEATURE, p_day: day });
      if (r.error) console.error('[usage] refund failed', r.error.message);
    },
  };
}
