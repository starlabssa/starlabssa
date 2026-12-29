import Link from 'next/link';
import { auth } from '@clerk/nextjs/server';
import SiteHeader from '@/components/SiteHeader';
import { settleCharge, type Settled } from '@/lib/billing';
import { isChargeId } from '@/lib/tap';

export const metadata = { title: 'Payment — STAR Labs', robots: { index: false } };

/** Tap sends the buyer back here with ?tap_id=chg_… */
export default async function BillingReturn({ searchParams }: { searchParams: Promise<{ tap_id?: string }> }) {
  const { tap_id } = await searchParams;
  const { userId } = await auth();
  let result: Settled | { state: 'unknown' } = { state: 'unknown' };
  if (userId && isChargeId(tap_id)) {
    try {
      result = await settleCharge(tap_id, userId);
    } catch (e) {
      console.error('[billing] return page', e);
    }
  }

  const date =
    result.state === 'paid' &&
    new Date(result.proUntil).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Riyadh' });
  const copy = {
    paid: ['Your pass is active', `You have full access until ${date}. Tap has emailed your receipt.`],
    pending: ['Your payment is still processing', 'This usually takes under a minute. Refresh this page to check again.'],
    failed: ['The payment did not go through', 'No pass was activated. You can try again or use a different card.'],
    unknown: ['We could not check this payment', 'If you were charged, your pass will activate by itself. Email starlabs.ksa@gmail.com if it has not within an hour.'],
  }[result.state];

  return (
    <main className="min-h-screen bg-white text-black">
      <SiteHeader />
      <div className="max-w-2xl mx-auto px-6 py-24">
        <h1 className="font-serif text-4xl mb-4">{copy[0]}</h1>
        <p className="text-neutral-700 text-lg leading-relaxed mb-8">{copy[1]}</p>
        <Link
          href={result.state === 'failed' ? '/pricing' : '/tutor'}
          className="inline-block bg-[#0a1628] text-white px-6 py-3 text-sm hover:opacity-90"
        >
          {result.state === 'failed' ? 'Back to passes' : 'Open the tutor'}
        </Link>
      </div>
    </main>
  );
}
