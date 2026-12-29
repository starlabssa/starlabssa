import { isChargeId, validSignature, type TapCharge } from '@/lib/tap';
import { settleCharge } from '@/lib/billing';

/** Tap calls this when a charge finishes, even if the buyer closed the tab. */
export async function POST(req: Request) {
  const secret = process.env.TAP_SECRET_KEY;
  if (!secret) return new Response(null, { status: 503 });
  const charge = (await req.json().catch(() => null)) as TapCharge | null;
  if (!charge || !isChargeId(charge.id) || !validSignature(charge, req.headers.get('hashstring'), secret)) {
    return new Response(null, { status: 401 });
  }
  try {
    await settleCharge(charge.id);
    return Response.json({ ok: true });
  } catch (e) {
    console.error('[billing] webhook failed', e);
    return new Response(null, { status: 500 });
  }
}
