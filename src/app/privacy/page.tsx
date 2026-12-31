import LegalPage from '@/components/LegalPage';

export const metadata = { title: 'Privacy — STAR Labs' };

export default function Privacy() {
  return (
    <LegalPage
      title="Privacy"
      updated="31 December 2026"
      sections={[
        ['The Modeler', ['Your image is processed inside your own browser and is never sent to us. AI depth downloads a model file from Hugging Face to your device; the image still stays with you.']],
        ['The tutor', [
          'To run your account we store your email address, your conversations, a count of your daily questions, and a record of any payments.',
          'Your questions and any photos you attach are sent to DeepSeek, an AI provider in China, to write the answers. We keep a text description of each photo with your conversation; we do not keep the photo.',
          'If you build a course, we store its name, your exam date, what you tell us you already know, and the text of the files you add. We do not keep the files themselves. That text is also sent to DeepSeek, to plan your chapters and answer your questions.',
          'Do not send names, ID numbers, patient details, or anything else you would not want processed outside Saudi Arabia.',
        ]],
        ['Companies that process data for us', ['Clerk (sign-in), Supabase (database), Vercel (hosting), DeepSeek (answers and photos), and Tap Payments (payments). Card details go straight to Tap; we never see them. These companies may process data outside Saudi Arabia.']],
        ['Your choices', [
          'You can delete any conversation from the tutor, which removes it from our database. Deleting a course removes its files, chapters and chapter chats.',
          'To get a copy of your data, correct it, or delete your account, email starlabs.ksa@gmail.com.',
        ]],
        ['Cookies', ['We use only the cookies needed to keep you signed in. There are no advertising trackers.']],
      ]}
    />
  );
}
