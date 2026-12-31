'use client';

import { useRef, useState } from 'react';
import { MATERIAL_KINDS, MATERIAL_LABELS, MAX_MATERIALS, type Material, type MaterialKind } from '@/lib/course-types';
import { readMaterial } from '@/lib/read-file';

const guessKind = (name: string): MaterialKind =>
  /syllab|outline|schedule|خطة|توصيف/i.test(name) ? 'syllabus' : /exam|quiz|midterm|final|test|اختبار|امتحان/i.test(name) ? 'exam' : 'notes';

export default function MaterialPicker({ value, onChange, disabled }: { value: Material[]; onChange: (m: Material[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState('');
  const [notes, setNotes] = useState<string[]>([]);
  const [paste, setPaste] = useState('');

  async function add(files: File[]) {
    const next = [...value];
    const said: string[] = [];
    for (const f of files) {
      if (next.length >= MAX_MATERIALS) {
        said.push(`A course can hold ${MAX_MATERIALS} files. The rest were left out.`);
        break;
      }
      setReading(f.name);
      try {
        const { text, cut } = await readMaterial(f);
        next.push({ kind: guessKind(f.name), name: f.name.replace(/\.[^.]+$/, '').slice(0, 200) || 'File', content: text });
        if (cut) said.push(`${f.name} is very long, so only the first part was kept (about 75 pages). Upload the chapters you need as separate files.`);
      } catch (e) {
        said.push((e as Error).message);
      }
    }
    setReading('');
    setNotes(said);
    onChange(next);
  }

  return (
    <div>
      <input
        ref={input}
        type="file"
        multiple
        accept=".pdf,.txt,.md,.tex,.csv"
        className="hidden"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          void add(files);
        }}
      />
      <button
        type="button"
        disabled={disabled || Boolean(reading)}
        onClick={() => input.current?.click()}
        className="border border-[#0a1628] text-[#0a1628] px-5 py-3 text-sm hover:bg-neutral-50 disabled:opacity-50"
      >
        {reading ? `Reading ${reading}…` : 'Add files'}
      </button>
      <p className="text-xs text-neutral-600 mt-2 leading-relaxed">
        PDF or text. Save slides and Word files as PDF first. Files are read in your browser; we keep their text, not the files.
      </p>

      {notes.length > 0 && (
        <ul role="alert" className="mt-3 border border-neutral-300 bg-neutral-50 px-4 py-3 text-sm space-y-1">
          {notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
      )}

      {value.length > 0 && (
        <ul className="mt-4 border border-neutral-200 divide-y divide-neutral-200">
          {value.map((m, i) => (
            <li key={i} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span dir="auto" className="flex-1 min-w-[10rem] text-sm truncate">{m.name}</span>
              <select
                aria-label={`What is ${m.name}?`}
                value={m.kind}
                disabled={disabled}
                onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, kind: e.target.value as MaterialKind } : x)))}
                className="border border-neutral-300 bg-white px-2 py-1.5 text-sm"
              >
                {MATERIAL_KINDS.map((k) => <option key={k} value={k}>{MATERIAL_LABELS[k]}</option>)}
              </select>
              <button type="button" disabled={disabled} onClick={() => onChange(value.filter((_, j) => j !== i))} className="text-sm text-neutral-600 underline underline-offset-4 hover:text-black">
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <details className="mt-4">
        <summary className="text-sm cursor-pointer text-[#0a1628] underline underline-offset-4">Paste text instead</summary>
        <textarea
          dir="auto"
          rows={5}
          value={paste}
          disabled={disabled}
          onChange={(e) => setPaste(e.target.value)}
          maxLength={50_000}
          aria-label="Syllabus or notes"
          placeholder="Paste your syllabus or notes"
          className="mt-3 w-full border border-neutral-300 px-4 py-3 text-base focus:outline-none focus:border-[#0a1628]"
        />
        <button
          type="button"
          disabled={disabled || !paste.trim() || value.length >= MAX_MATERIALS}
          onClick={() => {
            onChange([...value, { kind: value.some((m) => m.kind === 'syllabus') ? 'notes' : 'syllabus', name: 'Pasted text', content: paste.trim() }]);
            setPaste('');
          }}
          className="mt-2 border border-neutral-400 px-4 py-2 text-sm hover:border-[#0a1628] disabled:opacity-50"
        >
          Add this text
        </button>
      </details>
    </div>
  );
}
