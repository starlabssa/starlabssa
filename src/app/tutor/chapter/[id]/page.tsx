import TutorApp from '@/components/TutorApp';

export default async function ChapterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // key: moving between chapters starts from a clean chat.
  return <TutorApp key={id} chapterId={id} />;
}
