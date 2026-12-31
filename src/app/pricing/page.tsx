import Link from 'next/link';
import SiteHeader from '@/components/SiteHeader';
import BuyButton from '@/components/BuyButton';
import { CURRENCY, FREE_COURSES, FREE_DAILY_QUESTIONS, PLANS, PRO_COURSES, PRO_DAILY_QUESTIONS, type PlanId } from '@/lib/plans';
import { billingEnabled } from '@/lib/tap';

export const metadata = {
  title: 'Pricing — STAR Labs Tutor',
  description: `Start free with ${FREE_DAILY_QUESTIONS} questions a day. One-time study passes, no automatic renewal.`,
};
// Reads whether payments are switched on, so it cannot be frozen at build time.
export const dynamic = 'force-dynamic';

export default function PricingPage() {
  const onSale = billingEnabled();
  return (
    <main className="min-h-screen bg-white text-black">
      <SiteHeader />
      <div className="max-w-6xl mx-auto px-6 lg:px-10 py-16 lg:py-24">
        <h1 className="font-serif text-4xl lg:text-6xl leading-[1.02] mb-5 max-w-3xl text-balance">
          Free to start. One payment when you need more.
        </h1>
        <p className="text-neutral-600 text-lg leading-relaxed max-w-2xl mb-14">
          Passes are for STAR Labs Tutor. They end by themselves: nothing renews and no card is stored.
          The Modeler stays free.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 border border-neutral-300 divide-y md:divide-y-0 md:divide-x divide-neutral-300">
          <section className="p-8 flex flex-col">
            <h2 className="font-serif text-2xl mb-2">Free</h2>
            <p className="text-3xl font-serif mb-6">{CURRENCY} 0</p>
            <p className="text-sm text-neutral-700 leading-relaxed mb-8 flex-1">
              {FREE_DAILY_QUESTIONS} questions a day, with every tutor, study mode, and photo question. {FREE_COURSES} course in the course hub.
            </p>
            <Link href="/tutor" className="block text-center border border-[#0a1628] text-[#0a1628] py-3 text-sm hover:bg-neutral-50">
              Open the tutor
            </Link>
          </section>
          {(Object.keys(PLANS) as PlanId[]).map((id) => {
            const p = PLANS[id];
            return (
              <section key={id} className="p-8 flex flex-col">
                <h2 className="font-serif text-2xl mb-2">{p.name}</h2>
                <p className="text-3xl font-serif mb-6">
                  {CURRENCY} {p.amount} <span className="text-base font-sans text-neutral-600">for {p.days} days</span>
                </p>
                <p className="text-sm text-neutral-700 leading-relaxed mb-8 flex-1">
                  Up to {PRO_DAILY_QUESTIONS} questions a day and {PRO_COURSES} courses. {p.note}
                </p>
                {onSale ? (
                  <BuyButton plan={id} label={`Buy ${p.name.toLowerCase()}`} />
                ) : (
                  <p className="text-center border border-neutral-300 text-neutral-600 py-3 text-sm">On sale soon</p>
                )}
              </section>
            );
          })}
        </div>
        <p className="text-sm text-neutral-600 mt-6 max-w-2xl leading-relaxed">
          Payment is handled by Tap Payments. Your access starts as soon as the payment is confirmed. See the{' '}
          <Link href="/terms" className="underline underline-offset-4">terms and refund policy</Link>.
        </p>
      </div>
    </main>
  );
}
