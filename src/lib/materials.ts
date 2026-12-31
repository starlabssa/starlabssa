import type { Material } from './course-types';

/** Postgres rejects NUL; PDFs also carry ligatures and Arabic presentation forms that break searching. */
export const cleanText = (s: string) =>
  s.normalize('NFKC').replace(/\u0000/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

/** Give every material a fair share of the budget; what short ones leave over goes to long ones. */
export function shareBudget(lengths: number[], budget: number): number[] {
  const out = lengths.map(() => 0);
  let left = budget;
  const order = lengths.map((_, i) => i).sort((a, b) => lengths[a] - lengths[b]);
  order.forEach((i, n) => {
    out[i] = Math.min(lengths[i], Math.floor(left / (order.length - n)));
    left -= out[i];
  });
  return out;
}

/** Words cut to a rough stem, so "eigenvalues" finds "eigenvalue" and "القيمة" finds "قيمة". */
const words = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).map((w) => w.replace(/^(?:وال|بال|لل|ال)(?=.{3})/, '').replace(/(?<=.{3})s$/, '').slice(0, 7));

function chunk(text: string, size: number): string[] {
  const out: string[] = [];
  let at = 0;
  while (at < text.length) {
    let end = Math.min(text.length, at + size);
    if (end < text.length) {
      const brk = Math.max(text.lastIndexOf('\n', end), text.lastIndexOf('. ', end) + 1);
      if (brk > at + size / 2) end = brk;
    }
    const piece = text.slice(at, end).trim();
    if (piece) out.push(piece);
    at = end;
  }
  return out;
}

/**
 * The passages that best match a query, in reading order. Word matching, with
 * rare words counting more: no second AI service to pay for or send notes to.
 */
export function pickExcerpts(materials: Material[], query: string, budget = 10_000, size = 1_500): { name: string; text: string }[] {
  const pieces = materials.flatMap((m) => chunk(m.content, size).map((text) => ({ name: m.name, text, set: new Set(words(text)) })));
  const terms = [...new Set(words(query))];
  const weight = new Map(terms.map((t) => [t, Math.log(1 + pieces.length / (1 + pieces.filter((p) => p.set.has(t)).length))]));
  const ranked = pieces
    .map((p, i) => ({ i, score: terms.reduce((s, t) => s + (p.set.has(t) ? weight.get(t)! : 0), 0) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i);
  const chosen: number[] = [];
  let used = 0;
  for (const r of ranked) {
    if (used + pieces[r.i].text.length > budget) break;
    chosen.push(r.i);
    used += pieces[r.i].text.length;
  }
  return chosen.sort((a, b) => a - b).map((i) => ({ name: pieces[i].name, text: pieces[i].text }));
}

export type PdfItem = { str: string; transform: number[]; width: number; hasEOL: boolean };
const RTL = /[\u0590-\u08ff\ufb1d-\ufefc]/;

/**
 * PDFs often store Arabic one letter at a time, left to right as drawn. Lines
 * holding Arabic are put back in reading order by position on the page, while
 * numbers and Latin words inside them keep their own direction.
 */
export function pdfItemsToText(items: PdfItem[]): string {
  const lines: PdfItem[][] = [[]];
  for (const i of items) {
    lines.at(-1)!.push(i);
    if (i.hasEOL) lines.push([]);
  }
  return lines.map((line) => (line.some((i) => RTL.test(i.str)) ? rtlLine(line) : line.map((i) => i.str).join(''))).join('\n');
}

function rtlLine(line: PdfItem[]): string {
  const x = (i: PdfItem) => i.transform[4];
  const sorted = line.filter((i) => i.str).sort((a, b) => x(b) - x(a));
  const ordered: PdfItem[] = [];
  for (let n = 0; n < sorted.length; ) {
    let end = n;
    // A run with no Arabic reads left to right. Spaces at its edges stay outside it.
    while (end < sorted.length && !RTL.test(sorted[end].str)) end++;
    while (end > n && !sorted[end - 1].str.trim()) end--;
    if (end > n && sorted[n].str.trim()) {
      ordered.push(...sorted.slice(n, end).reverse());
      n = end;
    } else ordered.push(sorted[n++]);
  }
  return ordered.map((i) => i.str).join('');
}
