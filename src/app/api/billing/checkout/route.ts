import { currentUser } from '@clerk/nextjs/server';
import { CURRENCY, PLANS, type PlanId } from '@/lib/plans';
import { getOrCreateProfile } from '@/lib/profile';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { billingEnabled, createCharge } from '@/lib/tap';

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Please sign in first.' }, { status: 401 });
  if (!billingEnabled()) return Response.json({ error: 'Passes are not on sale yet.' }, { status: 503 });

  const body = await req.json().catch(() => null);
  const planId = body?.plan as PlanId;
  if (!Object.hasOwn(PLANS, String(planId))) return Response.json({ error: 'Unknown plan.' }, { status: 400 });
  const plan = PLANS[planId];
  const email = user.primaryEmailAddress?.emailAddress;
  if (!email) return Response.json({ error: 'Add an email address to your account first.' }, { status: 400 });

  await getOrCreateProfile();
  const { data: pay, error } = await supabaseAdmin
    .from('payments')
    .insert({ clerk_user_id: user.id, plan: planId, days: plan.days, amount: plan.amount, currency: CURRENCY })
    .select('id')
    .single();
  if (error || !pay) {
    console.error('[billing] insert failed', error?.message);
    return Response.json({ error: 'Checkout could not start. You have not been charged.' }, { status: 500 });
  }
  try {
    const charge = await createCharge({
      paymentId: pay.id,
      amount: plan.amount,
      currency: CURRENCY,
      description: `STAR Labs Tutor: ${plan.name}`,
      firstName: user.firstName || email.split('@')[0],
      email,
      siteUrl: process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin,
    });
    const link = await supabaseAdmin.from('payments').update({ tap_charge_id: charge.id }).eq('id', pay.id);
    if (link.error) throw new Error(link.error.message);
    const url = charge.transaction?.url;
    if (!url) throw new Error(`no payment page, status ${charge.status}`);
    return Response.json({ url });
  } catch (e) {
    console.error('[billing] checkout failed', e);
    return Response.json({ error: 'Checkout could not start. You have not been charged.' }, { status: 502 });
  }
}
