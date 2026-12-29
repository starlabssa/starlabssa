import LegalPage from '@/components/LegalPage';

export const metadata = { title: 'Privacy — STAR Labs' };

export default function Privacy() {
  return (
    <LegalPage
      title="Privacy"
      updated="29 December 2026"
      sections={[
        ['The Modeler', ['Your image is processed inside your own browser and is never sent to us. AI depth downloads a model file from Hugging Face to your device; the image still stays with you.']],
        ['The tutor', [
          'To run your account we store your email address, your conversations, a count of your daily questions, and a record of any payments.',
          'Your questions are sent to DeepSeek, an AI provider in China, to write the answers. Photos you attach are sent to Google, which turns them into text. We keep that text with your conversation; we do not keep the photo.',
          'Do not send names, ID numbers, patient details, or anything else you would not want processed outside Saudi Arabia.',
        ]],
        ['Companies that process data for us', ['Clerk (sign-in), Supabase (database), Vercel (hosting), DeepSeek (answers), Google (reading photos), and Tap Payments (payments). Card details go straight to Tap; we never see them. These companies may process data outside Saudi Arabia.']],
        ['Your choices', [
          'You can delete any conversation from the tutor, which removes it from our database.',
          'To get a copy of your data, correct it, or delete your account, email starlabs.ksa@gmail.com.',
        ]],
        ['Cookies', ['We use only the cookies needed to keep you signed in. There are no advertising trackers.']],
      ]}
    />
  );
}
