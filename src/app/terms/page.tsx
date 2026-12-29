import LegalPage from '@/components/LegalPage';
import { FREE_DAILY_QUESTIONS, PRO_DAILY_QUESTIONS } from '@/lib/plans';

export const metadata = { title: 'Terms and refunds — STAR Labs' };

export default function Terms() {
  return (
    <LegalPage
      title="Terms and refunds"
      updated="29 December 2026"
      sections={[
        ['Who we are', ['STAR Labs is based in Saudi Arabia and runs starlabssa.com. By using the site you accept these terms. Questions: starlabs.ksa@gmail.com.']],
        ['The tutor', [
          'STAR Labs Tutor is a study aid that uses artificial intelligence. It can be wrong. Check important answers against your course material.',
          'It does not give medical, legal, or financial advice. If you have a health concern, speak to a doctor.',
          'Follow your institution’s rules on AI tools. You are responsible for work you submit.',
        ]],
        ['The Modeler', ['You keep all rights to your images and the models made from them. Only use images you have the right to use. Models are provided as they are: check size and strength before relying on a print.']],
        ['Passes', [
          `The free plan includes ${FREE_DAILY_QUESTIONS} questions a day. A pass allows up to ${PRO_DAILY_QUESTIONS} a day for the number of days shown when you buy it.`,
          'A pass is a single payment. It does not renew. Buying another pass while one is active adds its days to the end. A pass is for one person.',
        ]],
        ['Refunds', [
          'If a pass does not work as described, or you change your mind, email starlabs.ksa@gmail.com within 7 days of paying and we will refund you, provided you have asked fewer than 50 questions with it. Refunds go back to the card you paid with.',
          'Nothing here limits rights you have under Saudi consumer and e-commerce law.',
        ]],
        ['Fair use', ['Do not share accounts, automate requests, try to get around limits, or use the site for anything unlawful. We may suspend accounts that do.']],
        ['Law', ['These terms are governed by the laws of the Kingdom of Saudi Arabia.']],
      ]}
    />
  );
}
