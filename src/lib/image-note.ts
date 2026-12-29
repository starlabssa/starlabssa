/** Stored messages carry a photo's transcription after this marker. The tutor reads it; the chat hides it. */
const MARK = "\n\n[Photo attached by the student. Transcription, produced by a vision model:]\n";

export const withImageNote = (text: string, transcription: string) => `${text}${MARK}${transcription}`;

export function withoutImageNote(content: string): string {
  const i = content.indexOf(MARK);
  if (i < 0) return content;
  return content.slice(0, i) || "[Photo]";
}
