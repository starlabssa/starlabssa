'use client';

import 'katex/dist/katex.min.css';
import {
  useState,
  useRef,
  useEffect,
  type ChangeEvent,
  type FormEvent,
  type RefObject,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import SiteHeader from '@/components/SiteHeader';
import TutorMarkdown from '@/components/TutorMarkdown';
import type { Chapter, Course } from '@/lib/course-types';
import { MAJORS, type Major } from '@/lib/majors';
import { MODES, MODE_LABELS, type Mode } from '@/lib/tutor-modes';

type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
  imageUrl?: string; // session-only preview; never persisted, never round-tripped
};

type AttachedImage = {
  name: string;
  previewUrl: string;
  dataBase64: string;
};


/**
 * Shrink a photo in the browser. Phone photos are 3-12 MB and the server accepts
 * 4.5 MB per request; 1600 px is plenty to read handwriting.
 */
async function shrinkImage(file: File): Promise<{ dataBase64: string; previewUrl: string }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * k);
  canvas.height = Math.round(bitmap.height * k);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; // transparent screenshots would turn black as JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const url = canvas.toDataURL('image/jpeg', 0.85);
  return { dataBase64: url.slice(url.indexOf(',') + 1), previewUrl: url };
}

type ConversationSummary = {
  id: string;
  major: Major;
  title: string;
  created_at: string;
  updated_at: string;
  chapter_id?: string | null;
};

type ChapterInfo = { course: Course; chapter: Chapter };

const CHAPTER_START: Record<Chapter['kind'], { mode: Mode; button: string; message: string }> = {
  refresher: { mode: 'learn', button: 'Start the refresher', message: 'Start the refresher. Check what I still know.' },
  chapter: { mode: 'learn', button: 'Start this chapter', message: 'Start this chapter.' },
  diagnostic: { mode: 'quiz', button: 'Start the diagnostic', message: 'Start the diagnostic with question 1.' },
  past_exam: { mode: 'guide', button: 'Start the review', message: 'Start the review with the first question.' },
  workshop: { mode: 'quiz', button: 'Start the workshop', message: 'Start the workshop with the first problem.' },
};

const MAJOR_LABELS: Record<Major, string> = {
  medicine: 'Medicine',
  engineering: 'Engineering',
  business: 'Business',
};

const MAJOR_TAGLINES: Record<Major, string> = {
  medicine:
    'Evidence-first, mechanism-led. For med, nursing, pharmacy, and health-science students.',
  engineering:
    'First-principles. Derives before asserting. Walks problems with units and intuition.',
  business:
    'Frameworks-aware, not framework-obsessed. Trade-offs over buzzwords.',
};

const STARTERS: Record<Major, string[]> = {
  medicine: [
    'Explain how beta-blockers lower blood pressure',
    'What distinguishes Crohn’s disease from ulcerative colitis?',
    'اشرح لي الدورة القلبية خطوة بخطوة',
  ],
  engineering: [
    'Why does a taller I-beam bend less?',
    'Derive the thermal efficiency of the Otto cycle',
    'اشرح لي قانون كيرشوف مع مثال محلول',
  ],
  business: [
    'When is NPV a better guide than IRR?',
    'Explain price elasticity with numbers',
    'ما الفرق بين التكاليف الثابتة والمتغيرة؟',
  ],
};

const LESSONS: Record<Major, string[]> = {
  medicine: ['Teach me acid-base balance from the basics', 'Teach me how to read an ECG', 'علمني فسيولوجيا الكلية من الصفر'],
  engineering: [
    'Teach me eigenvalues. I last did linear algebra two years ago',
    'Teach me shear and moment diagrams',
    'علمني قوانين الديناميكا الحرارية من الصفر',
  ],
  business: ['Teach me the time value of money', 'Teach me how the three financial statements connect', 'علمني تحليل نقطة التعادل من الصفر'],
};

/** Remembered in this browser, so a lesson reopens as a lesson. Falls back to Guide me. */
const modeKey = (id: string) => `tutor-mode:${id}`;
function savedMode(id: string, fallback: Mode = 'guide'): Mode {
  try {
    const m = localStorage.getItem(modeKey(id));
    return MODES.find((x) => x === m) ?? fallback;
  } catch {
    return fallback;
  }
}
function saveMode(id: string, mode: Mode) {
  try {
    localStorage.setItem(modeKey(id), mode);
  } catch {}
}

type ErrorState =
  | { kind: 'unauthorized' }
  | { kind: 'limit'; pro: boolean }
  | { kind: 'general'; message: string }
  | null;

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : '2-digit',
  });
}

export default function TutorApp({ chapterId }: { chapterId?: string }) {
  const router = useRouter();
  const [chapter, setChapter] = useState<ChapterInfo | null>(null);
  const [chapterProblem, setChapterProblem] = useState('');
  const [major, setMajor] = useState<Major | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<ErrorState>(null);
  const [mode, setMode] = useState<Mode>('learn');
  const [remaining, setRemaining] = useState<number | null>(null);
  const [billing, setBilling] = useState(false);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [attachedImage, setAttachedImage] = useState<AttachedImage | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleAttachImage(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file later
    if (!file) return;
    try {
      setAttachedImage({ name: file.name, ...(await shrinkImage(file)) });
      setError(null);
    } catch {
      setError({ kind: 'general', message: 'That image could not be opened. Try a JPEG or PNG.' });
    }
  }

  function clearAttachedImage() {
    setAttachedImage(null);
  }

  // Fetch conversation list once on mount. If 401, silently ignore.
  useEffect(() => {
    let cancelled = false;
    fetch('/api/conversations')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.conversations) {
          setConversations(data.conversations);
        }
      })
      .catch(() => {});
    fetch('/api/usage')
      .then((r) => (r.ok ? r.json() : null))
      .then((u) => {
        if (cancelled || !u) return;
        setRemaining(u.pro ? null : u.remaining);
        setBilling(u.billing);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Opened from a course: load the chapter and pick up its chat where it stopped.
  async function openChapter(id: string, isCancelled = () => false) {
    const r = await fetch(`/api/chapters/${id}`).catch(() => null);
    if (isCancelled()) return;
    if (!r?.ok) {
      setChapterProblem(
        r?.status === 401 ? 'Sign in to open this chapter.' : r?.status === 404 ? 'This chapter does not exist, or it belongs to another account.' : 'The chapter could not be loaded. Refresh the page to try again.',
      );
      return;
    }
    const { course, chapter, conversation } = await r.json();
    if (isCancelled()) return;
    setChapter({ course, chapter });
    setMajor(course.major);
    setMode(CHAPTER_START[chapter.kind as Chapter['kind']].mode);
    if (conversation) await loadConversation(conversation, chapter.kind);
  }
  useEffect(() => {
    if (!chapterId) return;
    let cancelled = false;
    void openChapter(chapterId, () => cancelled);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId]);

  async function toggleDone() {
    if (!chapter) return;
    const before = chapter;
    const status = chapter.chapter.status === 'done' ? 'doing' : 'done';
    setChapter({ ...chapter, chapter: { ...chapter.chapter, status } });
    const r = await fetch(`/api/chapters/${chapter.chapter.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }).catch(() => null);
    if (!r?.ok) {
      setChapter(before);
      setError({ kind: 'general', message: 'That could not be saved. Try again in a moment.' });
    }
  }

  useEffect(() => {
    // Follow the answer only while the student is at the bottom, so they can scroll up and read.
    const el = scrollRef.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTop = el.scrollHeight;
  }, [messages, streaming]);

  function resetToPicker() {
    abortRef.current?.abort();
    setChapter(null);
    setMajor(null);
    setConversationId(null);
    setMessages([]);
    setInput('');
    setStreaming(false);
    setError(null);
    setAttachedImage(null);
    setMobileSidebarOpen(false);
  }

  /** A new chat is a general one; a chapter keeps its single chat. */
  function startNewConversation() {
    abortRef.current?.abort();
    setChapter(null);
    setConversationId(null);
    setMessages([]);
    setInput('');
    setStreaming(false);
    setError(null);
    setAttachedImage(null);
    setMobileSidebarOpen(false);
  }

  async function loadConversation(conv: ConversationSummary, inChapter?: Chapter['kind']) {
    if (conv.chapter_id && !inChapter) {
      setMobileSidebarOpen(false);
      if (conv.chapter_id === chapter?.chapter.id) return;
      if (conv.chapter_id === chapterId) await openChapter(chapterId); // already at this address
      else router.push(`/tutor/chapter/${conv.chapter_id}`);
      return;
    }
    abortRef.current?.abort();
    if (!inChapter) setChapter(null);
    setLoadingConversation(true);
    setError(null);
    setMobileSidebarOpen(false);
    try {
      const res = await fetch(`/api/conversations/${conv.id}`);
      if (!res.ok) {
        setError({
          kind: 'general',
          message: 'Could not load that conversation.',
        });
        return;
      }
      const data = await res.json();
      setMajor(conv.major);
      setConversationId(conv.id);
      setMode(savedMode(conv.id, inChapter && CHAPTER_START[inChapter].mode));
      setMessages(
        (data.messages ?? []).map((m: { role: string; content: string }) => ({
          role: m.role as ChatMessage['role'],
          content: m.content,
        })),
      );
      setInput('');
    } catch {
      setError({ kind: 'general', message: 'Network error.' });
    } finally {
      setLoadingConversation(false);
    }
  }

  async function deleteConversation(id: string) {
    if (
      !window.confirm('Delete this conversation? This cannot be undone.')
    )
      return;
    try {
      const res = await fetch(`/api/conversations/${id}`, { method: 'DELETE' });
      if (!res.ok) return;
      setConversations((cs) => cs.filter((c) => c.id !== id));
      if (conversationId === id) {
        setConversationId(null);
        setMessages([]);
      }
    } catch {
      // silent
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input.trim(), attachedImage);
  }

  /** Put a failed question back in the box so nothing typed is lost. */
  function restore(text: string, image: AttachedImage | null) {
    setMessages((m) => m.slice(0, -2));
    setInput(text);
    setAttachedImage(image);
  }

  async function send(text: string, currentImage: AttachedImage | null) {
    if (!major || (!text && !currentImage) || streaming) return;

    setMessages((m) => [
      ...m,
      { role: 'user', content: text, imageUrl: currentImage?.previewUrl },
      { role: 'assistant', content: '' },
    ]);
    setInput('');
    setAttachedImage(null);
    setError(null);
    setStreaming(true);
    requestAnimationFrame(() => {
      if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    });

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const wasNewConversation = conversationId === null;

    try {
      const res = await fetch('/api/tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          major,
          mode,
          conversationId,
          ...(chapter && !conversationId ? { chapterId: chapter.chapter.id } : {}),
          message: text,
          ...(currentImage ? { image: { mimeType: 'image/jpeg', dataBase64: currentImage.dataBase64 } } : {}),
        }),
        signal: ctrl.signal,
      });

      if (res.status === 401) {
        setError({ kind: 'unauthorized' });
        restore(text, currentImage);
        return;
      }
      if (!res.ok || !res.body) {
        const info = await res.json().catch(() => null);
        if (res.status === 429) {
          setRemaining(0);
          setError({ kind: 'limit', pro: Boolean(info?.pro) });
        } else {
          setError({
            kind: 'general',
            message: info?.error ?? 'The tutor could not be reached. Try again in a moment.',
          });
        }
        restore(text, currentImage);
        return;
      }
      const left = res.headers.get('X-Questions-Left');
      if (left !== null) setRemaining((r) => (r === null ? null : Number(left)));

      const returnedConvId = res.headers.get('X-Conversation-Id');
      if (returnedConvId) {
        setConversationId(returnedConvId);
        saveMode(returnedConvId, mode);
        if (wasNewConversation) {
          setChapter((c) => (c && c.chapter.status === 'todo' ? { ...c, chapter: { ...c.chapter, status: 'doing' } } : c));
          const nowIso = new Date().toISOString();
          const newConv: ConversationSummary = {
            id: returnedConvId,
            major,
            chapter_id: chapter?.chapter.id ?? null,
            title: chapter ? chapter.chapter.title : (text || 'Photo question')
              .split(/\s+/)
              .slice(0, 6)
              .join(' ')
              .slice(0, 80),
            created_at: nowIso,
            updated_at: nowIso,
          };
          setConversations((cs) => [newConv, ...cs]);
        } else {
          setConversations((cs) => {
            const target = cs.find((c) => c.id === returnedConvId);
            if (!target) return cs;
            const bumped = {
              ...target,
              updated_at: new Date().toISOString(),
            };
            return [bumped, ...cs.filter((c) => c.id !== returnedConvId)];
          });
        }
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';
        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const json = JSON.parse(payload);
            const delta: string | undefined =
              json?.choices?.[0]?.delta?.content;
            if (delta) {
              setMessages((m) => {
                const copy = [...m];
                const last = copy[copy.length - 1];
                if (last && last.role === 'assistant') {
                  copy[copy.length - 1] = {
                    ...last,
                    content: last.content + delta,
                  };
                }
                return copy;
              });
            }
          } catch {
            // ignore malformed SSE
          }
        }
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        // Stopped before the first word: drop the empty bubble.
        setMessages((m) => (m.at(-1)?.role === 'assistant' && !m.at(-1)?.content ? m.slice(0, -1) : m));
        return;
      }
      setError({
        kind: 'general',
        message: 'The connection dropped. Check your internet and try again.',
      });
      setMessages((m) =>
        m[m.length - 1]?.role === 'assistant' &&
        m[m.length - 1].content === ''
          ? m.slice(0, -1)
          : m,
      );
    } finally {
      // A newer request may already be running after a switch of conversation.
      if (abortRef.current === ctrl) {
        setStreaming(false);
        abortRef.current = null;
      }
    }
  }

  return (
    <main className={`bg-white text-black flex flex-col ${major === null ? 'min-h-screen' : 'h-dvh'}`}>
      <SiteHeader />
      {chapterId && major === null ? (
        <div className="max-w-3xl w-full mx-auto px-6 lg:px-10 py-16 text-neutral-700" role={chapterProblem ? 'alert' : 'status'}>
          <p className="mb-5">{chapterProblem || 'Opening the chapter…'}</p>
          {chapterProblem && (
            <Link href="/tutor/courses" className="text-[#0a1628] underline underline-offset-4">
              My courses
            </Link>
          )}
        </div>
      ) : major === null ? (
        <PickerScreen onPick={setMajor} />
      ) : (
        <ChatScreen
          major={major}
          conversationId={conversationId}
          messages={messages}
          input={input}
          setInput={setInput}
          streaming={streaming}
          loadingConversation={loadingConversation}
          error={error}
          conversations={conversations}
          mobileSidebarOpen={mobileSidebarOpen}
          setMobileSidebarOpen={setMobileSidebarOpen}
          onSubmit={onSubmit}
          onAsk={(q) => void send(q, null)}
          onStop={() => abortRef.current?.abort()}
          mode={mode}
          setMode={setMode}
          remaining={remaining}
          billing={billing}
          onChangeMajor={resetToPicker}
          chapter={chapter}
          onToggleDone={() => void toggleDone()}
          onNewConversation={startNewConversation}
          onLoadConversation={loadConversation}
          onDeleteConversation={deleteConversation}
          scrollRef={scrollRef}
          attachedImage={attachedImage}
          fileInputRef={fileInputRef}
          onAttachImage={handleAttachImage}
          onClearAttachedImage={clearAttachedImage}
        />
      )}
    </main>
  );
}

function PickerScreen({ onPick }: { onPick: (m: Major) => void }) {
  return (
    <>
      <section className="border-b border-neutral-200">
        <div className="max-w-6xl mx-auto px-6 lg:px-10 py-20 lg:py-28">
          <div className="font-mono text-[10px] uppercase tracking-[0.3em] text-[#0a1628] mb-6">
            STAR Labs Tutor
          </div>
          <h1 className="font-serif text-5xl lg:text-7xl text-black leading-[0.95] mb-8 max-w-3xl">
            Pick your
            <br />
            <em className="text-[#0a1628] not-italic">major</em>.
            <br />
            Start learning.
          </h1>
          <p className="text-neutral-600 text-lg leading-relaxed max-w-2xl">
            Each tutor is tuned for the discipline you&apos;re studying — different
            reasoning style, different priorities, different way of explaining things.
          </p>
        </div>
      </section>

      <section className="border-b border-neutral-200">
        <div className="max-w-6xl mx-auto px-6 lg:px-10 py-12 flex flex-wrap items-center justify-between gap-6">
          <div className="max-w-xl">
            <h2 className="font-serif text-2xl text-black mb-2">Study a whole course</h2>
            <p className="text-neutral-600 leading-relaxed">
              Add your syllabus, notes and past exams. Get chapters, progress and exam prep planned around your exam date.
            </p>
          </div>
          <Link href="/tutor/courses" className="bg-[#0a1628] text-white px-6 py-3 text-sm hover:opacity-90">
            Open my courses
          </Link>
        </div>
      </section>

      <section>
        <div className="max-w-6xl mx-auto px-6 lg:px-10 py-16">
          <div className="flex items-baseline justify-between mb-10">
            <h2 className="font-serif text-2xl text-black">Choose a tutor</h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-neutral-500">
              {MAJORS.length} available
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-px bg-neutral-200">
            {MAJORS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onPick(m)}
                className="group bg-white p-8 hover:bg-neutral-50 transition-colors flex flex-col text-left"
              >
                <div className="flex items-start justify-between mb-5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-neutral-500">
                    Tutor / {m}
                  </div>
                  <span className="font-mono text-[10px] text-[#0a1628] opacity-0 group-hover:opacity-100 transition-opacity">
                    →
                  </span>
                </div>
                <h3 className="font-serif text-2xl text-black mb-3">
                  {MAJOR_LABELS[m]}
                </h3>
                <p className="text-neutral-600 leading-relaxed text-sm flex-1">
                  {MAJOR_TAGLINES[m]}
                </p>
              </button>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

function ChatScreen({
  major,
  conversationId,
  messages,
  input,
  setInput,
  streaming,
  loadingConversation,
  error,
  conversations,
  mobileSidebarOpen,
  setMobileSidebarOpen,
  onSubmit,
  onAsk,
  onStop,
  mode,
  setMode,
  remaining,
  billing,
  onChangeMajor,
  chapter,
  onToggleDone,
  onNewConversation,
  onLoadConversation,
  onDeleteConversation,
  scrollRef,
  attachedImage,
  fileInputRef,
  onAttachImage,
  onClearAttachedImage,
}: {
  major: Major;
  conversationId: string | null;
  messages: ChatMessage[];
  input: string;
  setInput: (s: string) => void;
  streaming: boolean;
  loadingConversation: boolean;
  error: ErrorState;
  conversations: ConversationSummary[];
  mobileSidebarOpen: boolean;
  setMobileSidebarOpen: (b: boolean) => void;
  onSubmit: (e: FormEvent) => void;
  onAsk: (question: string) => void;
  onStop: () => void;
  mode: Mode;
  setMode: (m: Mode) => void;
  remaining: number | null;
  billing: boolean;
  onChangeMajor: () => void;
  chapter: ChapterInfo | null;
  onToggleDone: () => void;
  onNewConversation: () => void;
  onLoadConversation: (c: ConversationSummary) => void;
  onDeleteConversation: (id: string) => void;
  scrollRef: RefObject<HTMLDivElement | null>;
  attachedImage: AttachedImage | null;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onAttachImage: (e: ChangeEvent<HTMLInputElement>) => void;
  onClearAttachedImage: () => void;
}) {
  return (
    <section className="flex-1 flex min-h-0">
      <Sidebar
        conversations={conversations}
        conversationId={conversationId}
        onNewConversation={onNewConversation}
        onLoadConversation={onLoadConversation}
        onDeleteConversation={onDeleteConversation}
        className="hidden lg:flex"
      />

      <div className="flex-1 flex flex-col min-w-0">
        <div className="border-b border-neutral-200 bg-white">
          <div className="max-w-3xl mx-auto px-6 lg:px-10 py-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            {chapter ? (
              <div dir="auto" className="min-w-0 basis-full sm:basis-0 sm:grow font-serif text-lg leading-snug truncate">
                {chapter.chapter.title}
              </div>
            ) : (
              <div className="font-mono text-[10px] uppercase tracking-[0.3em] text-[#0a1628] truncate">
                STAR Labs Tutor / {MAJOR_LABELS[major]}
              </div>
            )}
            <div className="flex items-center gap-5 shrink-0">
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(true)}
                className="lg:hidden font-mono text-[10px] uppercase tracking-[0.2em] text-neutral-600 hover:text-[#0a1628] transition-colors"
              >
                Recent
              </button>
              {chapter ? (
                <>
                  <button
                    type="button"
                    onClick={onToggleDone}
                    className="border border-neutral-300 px-3 py-1.5 text-xs text-[#0a1628] hover:border-[#0a1628]"
                  >
                    {chapter.chapter.status === 'done' ? 'Done. Reopen' : 'Mark as done'}
                  </button>
                  <Link href={`/tutor/courses/${chapter.course.id}`} className="text-xs text-[#0a1628] underline underline-offset-4">
                    Course hub
                  </Link>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onChangeMajor}
                  className="font-mono text-[10px] uppercase tracking-[0.2em] text-neutral-600 hover:text-[#0a1628] transition-colors"
                >
                  ← Change major
                </button>
              )}
            </div>
          </div>
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          <div className="max-w-3xl mx-auto px-6 lg:px-10 py-10 flex flex-col gap-8">
            {loadingConversation && (
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-neutral-500">
                Loading conversation…
              </div>
            )}

            {!loadingConversation && messages.length === 0 && chapter && (
              <div className="text-center py-16">
                <p dir="auto" className="font-serif text-2xl text-black mb-3 text-balance">{chapter.chapter.title}</p>
                <p dir="auto" className="text-neutral-600 text-sm mb-8 max-w-md mx-auto leading-relaxed">{chapter.chapter.summary}</p>
                <button
                  type="button"
                  onClick={() => onAsk(CHAPTER_START[chapter.chapter.kind].message)}
                  className="bg-[#0a1628] text-white px-6 py-3 text-sm hover:opacity-90"
                >
                  {CHAPTER_START[chapter.chapter.kind].button}
                </button>
              </div>
            )}

            {!loadingConversation && messages.length === 0 && !chapter && (
              <div className="text-center py-16">
                <p className="font-serif text-2xl text-black mb-3">
                  {mode === 'learn' ? 'What do you want to learn?' : 'Ask your first question.'}
                </p>
                <p className="text-neutral-600 text-sm mb-8">
                  {mode === 'learn'
                    ? 'Name a topic. Add your exam date or paste your syllabus, and the lesson is planned around it.'
                    : 'Type it in English or Arabic, or photograph the problem.'}
                </p>
                <div className="flex flex-col gap-2 max-w-md mx-auto">
                  {(mode === 'learn' ? LESSONS : STARTERS)[major].map((q) => (
                    <button
                      key={q}
                      type="button"
                      dir="auto"
                      onClick={() => onAsk(q)}
                      className="border border-neutral-300 px-4 py-3 text-sm text-start text-black hover:border-[#0a1628] hover:bg-neutral-50 transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m, i) => (
              <div
                key={i}
                className={
                  m.role === 'user' ? 'flex justify-end' : 'flex justify-start'
                }
              >
                <div
                  className={
                    m.role === 'user'
                      ? 'max-w-[80%] bg-[#0a1628] text-white px-5 py-3 rounded-2xl rounded-br-md'
                      : 'w-full min-w-0 text-black'
                  }
                >
                  <div
                    className={
                      m.role === 'user'
                        ? 'font-mono text-[10px] uppercase tracking-[0.2em] text-white/60 mb-2'
                        : 'font-mono text-[10px] uppercase tracking-[0.2em] text-[#0a1628] mb-2'
                    }
                  >
                    {m.role === 'user' ? 'You' : 'Tutor'}
                  </div>
                  {m.role === 'user' ? (
                    <>
                      {m.imageUrl && (
                        <img
                          src={m.imageUrl}
                          alt="Attached"
                          className="max-w-full max-h-80 mb-2 rounded-lg object-contain bg-black/10"
                        />
                      )}
                      {m.content && (
                        <div dir="auto" className="whitespace-pre-wrap leading-relaxed text-[15px]">
                          {m.content}
                        </div>
                      )}
                    </>
                  ) : (
                    <div dir="auto" className="text-[15px]">
                      {m.content ? (
                        <>
                          <TutorMarkdown content={m.content} />
                          {!(streaming && i === messages.length - 1) && <CopyButton text={m.content} />}
                        </>
                      ) : streaming && i === messages.length - 1 ? (
                        <span className="text-neutral-600 text-sm">Thinking…</span>
                      ) : null}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {error?.kind === 'unauthorized' && (
              <div className="border border-neutral-200 bg-neutral-50 px-5 py-4">
                <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#0a1628] mb-2">
                  Sign in required
                </div>
                <p className="text-sm text-neutral-700 mb-3">
                  You need to be signed in to chat with the tutor.
                </p>
                <Link
                  href="/sign-in"
                  className="inline-block font-mono text-[10px] uppercase tracking-[0.2em] text-white bg-[#0a1628] px-4 py-2 hover:opacity-90 transition"
                >
                  Sign in →
                </Link>
              </div>
            )}

            {error?.kind === 'limit' && (
              <div role="alert" className="border border-neutral-300 bg-neutral-50 px-5 py-4">
                <h2 className="font-serif text-lg text-black mb-1">You have used today&apos;s questions</h2>
                <p className="text-sm text-neutral-700 mb-3">
                  Your allowance resets at midnight, Riyadh time. Your question is still in the box below.
                </p>
                {billing && !error.pro && (
                  <Link href="/pricing" className="inline-block text-sm text-white bg-[#0a1628] px-4 py-2 hover:opacity-90">
                    See study passes
                  </Link>
                )}
              </div>
            )}

            {error?.kind === 'general' && (
              <div className="border border-neutral-200 bg-neutral-50 px-5 py-4">
                <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#0a1628] mb-2">
                  Something went wrong
                </div>
                <p className="text-sm text-neutral-700">{error.message}</p>
              </div>
            )}
          </div>
        </div>

        <form onSubmit={onSubmit} className="border-t border-neutral-200 bg-white">
          <div className="max-w-3xl mx-auto px-6 lg:px-10 py-5">
            {attachedImage && (
              <div className="mb-3 flex items-center gap-3 border border-neutral-200 bg-neutral-50 px-3 py-2 w-fit max-w-full">
                <img
                  src={attachedImage.previewUrl}
                  alt="Attachment preview"
                  className="h-12 w-12 object-cover"
                />
                <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-neutral-600 truncate max-w-[200px]">
                  {attachedImage.name}
                </span>
                <button
                  type="button"
                  onClick={onClearAttachedImage}
                  aria-label="Remove image"
                  className="font-mono text-[14px] leading-none text-neutral-500 hover:text-[#0a1628] px-1"
                >
                  ×
                </button>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-2 mb-3" role="group" aria-label="How the tutor should help">
              {MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  title={MODE_LABELS[m].hint}
                  onClick={() => setMode(m)}
                  className={`border px-3 py-1.5 text-xs transition-colors ${
                    mode === m
                      ? 'border-[#0a1628] bg-[#0a1628] text-white'
                      : 'border-neutral-300 text-neutral-700 hover:border-[#0a1628]'
                  }`}
                >
                  {MODE_LABELS[m].name}
                </button>
              ))}
              {remaining !== null && (
                <span className="text-xs text-neutral-600 sm:ml-auto tabular-nums">
                  {remaining} {remaining === 1 ? 'question' : 'questions'} left today
                </span>
              )}
              <p className="basis-full text-xs text-neutral-600">{MODE_LABELS[mode].hint}</p>
            </div>
            <div className="flex gap-2 sm:gap-3 items-end">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={onAttachImage}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={streaming || loadingConversation}
                aria-label="Attach image"
                title="Attach an image"
                className="border border-neutral-300 px-3 sm:px-4 h-[50px] text-sm text-neutral-700 hover:text-[#0a1628] hover:border-[#0a1628] transition disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
              >
                Photo
              </button>
              <textarea
                value={input}
                dir="auto"
                rows={Math.min(6, Math.max(1, input.split('\n').length))}
                maxLength={8000}
                aria-label="Your question"
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  // Enter sends, Shift+Enter breaks the line. isComposing: mid-word in an input method.
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder={attachedImage ? 'Add a question (optional)' : 'Ask the tutor'}
                disabled={loadingConversation}
                className="flex-1 min-w-0 resize-none border border-neutral-300 px-4 py-3 text-base leading-6 text-black placeholder-neutral-500 focus:outline-none focus:border-[#0a1628] disabled:bg-neutral-100"
              />
              {streaming ? (
                <button
                  type="button"
                  onClick={onStop}
                  className="border border-[#0a1628] text-[#0a1628] text-sm px-5 h-[50px] hover:bg-neutral-50"
                >
                  Stop
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={loadingConversation || (!input.trim() && !attachedImage)}
                  className="bg-[#0a1628] text-white text-sm px-5 h-[50px] hover:opacity-90 transition disabled:bg-neutral-300 disabled:cursor-not-allowed"
                >
                  Ask
                </button>
              )}
            </div>
          </div>
        </form>
      </div>

      {mobileSidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-white flex flex-col">
          <div className="border-b border-neutral-200 px-5 py-5 flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#0a1628]">
              Recent
            </span>
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              className="font-mono text-[10px] uppercase tracking-[0.2em] text-neutral-600 hover:text-[#0a1628] transition-colors"
            >
              Close ×
            </button>
          </div>
          <Sidebar
            conversations={conversations}
            conversationId={conversationId}
            onNewConversation={onNewConversation}
            onLoadConversation={onLoadConversation}
            onDeleteConversation={onDeleteConversation}
            className="flex flex-1"
            hideHeader
          />
        </div>
      )}
    </section>
  );
}

function Sidebar({
  conversations,
  conversationId,
  onNewConversation,
  onLoadConversation,
  onDeleteConversation,
  className,
  hideHeader,
}: {
  conversations: ConversationSummary[];
  conversationId: string | null;
  onNewConversation: () => void;
  onLoadConversation: (c: ConversationSummary) => void;
  onDeleteConversation: (id: string) => void;
  className?: string;
  hideHeader?: boolean;
}) {
  return (
    <aside
      className={`${className ?? ''} w-full lg:w-72 lg:border-r border-neutral-200 bg-white flex-col`}
    >
      {!hideHeader && (
        <div className="px-5 py-5 border-b border-neutral-200 flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#0a1628]">
            Recent
          </span>
          <button
            type="button"
            onClick={onNewConversation}
            className="font-mono text-[10px] uppercase tracking-[0.2em] text-neutral-600 hover:text-[#0a1628] transition-colors"
          >
            + New
          </button>
        </div>
      )}
      {hideHeader && (
        <div className="px-5 py-3 border-b border-neutral-200">
          <button
            type="button"
            onClick={onNewConversation}
            className="font-mono text-[10px] uppercase tracking-[0.2em] text-neutral-600 hover:text-[#0a1628] transition-colors"
          >
            + New conversation
          </button>
        </div>
      )}
      <div className="flex-1 overflow-y-auto">
        {conversations.length === 0 ? (
          <div className="p-5 text-sm text-neutral-500">No past chats yet.</div>
        ) : (
          <ul className="divide-y divide-neutral-200">
            {conversations.map((c) => {
              const active = c.id === conversationId;
              return (
                <li
                  key={c.id}
                  className={`group flex items-start ${active ? 'bg-neutral-50' : 'hover:bg-neutral-50'} transition-colors`}
                >
                  <button
                    type="button"
                    onClick={() => onLoadConversation(c)}
                    className="flex-1 text-left px-5 py-4 min-w-0"
                  >
                    <div className="font-mono text-[9px] uppercase tracking-[0.2em] text-[#0a1628] mb-1.5">
                      {MAJOR_LABELS[c.major]} · {formatShortDate(c.updated_at)}
                    </div>
                    <div className="text-sm text-black truncate">
                      {c.title || 'Untitled chat'}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteConversation(c.id)}
                    aria-label="Delete conversation"
                    className="lg:opacity-0 group-hover:opacity-100 focus:opacity-100 text-neutral-500 hover:text-[#0a1628] transition px-3 py-4"
                  >
                    ×
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          },
          () => {},
        )
      }
      className="mt-3 text-xs text-neutral-600 hover:text-[#0a1628] underline underline-offset-4"
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}
