import 'server-only';
import { supabaseAdmin } from './supabase-admin';
import { getCharge, type TapCharge } from './tap';

export type Settled = { state: 'paid'; proUntil: string } | { state: 'pending' } | { state: 'failed' };

/**
 * Ask Tap for the charge and act only on its answer, never on what a browser or
 * webhook body claims. Unlocks access once the exact amount has been captured.
 * Pass `userId` to also require that the payment belongs to that person.
 */
export async function settleCharge(chargeId: string, userId?: string): Promise<Settled> {
  const charge: TapCharge = await getCharge(chargeId);
  const { data: pay, error } = await supabaseAdmin
    .from('payments')
    .select('id, clerk_user_id, amount, currency, status')
    .eq('tap_charge_id', charge.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!pay || (userId && pay.clerk_user_id !== userId)) return { state: 'failed' };

  if (charge.status === 'CAPTURED') {
    if (Number(charge.amount) !== Number(pay.amount) || charge.currency !== pay.currency) {
      console.error('[billing] amount mismatch', charge.id);
      return { state: 'failed' };
    }
    const { data, error: e } = await supabaseAdmin.rpc('fulfil_payment', { p_payment: pay.id, p_charge: charge.id });
    if (e || !data) throw new Error(e?.message ?? 'fulfil_payment returned nothing');
    return { state: 'paid', proUntil: data as string };
  }
  if (charge.status === 'INITIATED' || charge.status === 'IN_PROGRESS') return { state: 'pending' };
  await supabaseAdmin.from('payments').update({ status: charge.status }).eq('id', pay.id).neq('status', 'CAPTURED');
  return { state: 'failed' };
}
