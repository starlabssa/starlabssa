export const MODES = ['guide', 'solve', 'quiz'] as const;
export type Mode = (typeof MODES)[number];

export const MODE_LABELS: Record<Mode, { name: string; hint: string }> = {
  guide: { name: 'Guide me', hint: 'Hints first, answers when you ask' },
  solve: { name: 'Show the solution', hint: 'Full worked steps' },
  quiz: { name: 'Quiz me', hint: 'One question at a time, marked' },
};

/** Appended after the major's prompt, so that long prompt stays cacheable. */
export const MODE_PROMPTS: Record<Mode, string> = {
  guide: `MODE: GUIDE. Concept questions get a direct, clear explanation. For a problem to solve, give the next step or a hint and one question that moves the student forward. If they ask for the full solution, give it at once without making them ask twice.`,
  solve: `MODE: SOLUTION. Give the complete worked solution now: numbered steps, the reason for each step, units carried through, the final answer in bold, then one line on how to check it. Do not hold anything back or ask what they have tried.`,
  quiz: `MODE: QUIZ. Test the student on the topic they name. Ask exactly ONE question per message and wait. When they answer: say whether it is right, explain why in two or three sentences, then ask the next question, harder if they were right and easier if not. Every five questions, sum up what they know and what to review. If they have not named a topic, ask for it.`,
};

export const SHARED_RULES = `MATH: Write inline math as $...$ and display math as $$...$$. Never put LaTeX inside plain parentheses or code blocks.

ACCURACY: Recheck arithmetic before giving a result. If the question or an image transcription is incomplete or unclear, say exactly what is missing.`;

/** Chosen here, because one rule covering both languages made Arabic leak into English answers. */
export function languageRule(message: string): string {
  if (/[\u0600-\u06ff]/.test(message)) {
    return "LANGUAGE: Reply in clear Modern Standard Arabic. Add the English technical term in parentheses the first time each one appears, because exams and textbooks often use it.";
  }
  if (!message) return "LANGUAGE: Reply in the language used in the photo, and only that language. If it has no text, reply in English.";
  return "LANGUAGE: Reply only in the language of the student's latest message. Do not add translations of terms into any other language.";
}
