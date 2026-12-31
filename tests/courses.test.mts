import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chapterPrompt } from '../src/lib/chapter-prompt.ts';
import { daysUntil, type Chapter, type Course } from '../src/lib/course-types.ts';
import { cleanText, pdfItemsToText, pickExcerpts, shareBudget } from '../src/lib/materials.ts';

test('days are counted in Riyadh', () => {
  assert.equal(daysUntil('2027-01-14', new Date('2026-12-31T13:00:00Z')), 14);
  assert.equal(daysUntil('2027-01-01', new Date('2026-12-31T22:00:00Z')), 0);
  assert.equal(daysUntil('2026-12-30', new Date('2026-12-31T13:00:00Z')), -1);
});

test('short files leave their share to long ones', () => {
  assert.deepEqual(shareBudget([100, 5000, 5000], 6100), [100, 3000, 3000]);
  assert.deepEqual(shareBudget([10, 20], 1000), [10, 20]);
  assert.deepEqual(shareBudget([], 10), []);
});

const filler = (w: string) => Array.from({ length: 400 }, (_, i) => `${w} sentence ${i} about something.`).join('\n');
test('the matching passage is found inside a long file, in English and Arabic', () => {
  const m = [{ kind: 'notes' as const, name: 'Week 3', content: `${filler('Padding')}\nAn eigenvalue scales its eigenvector.\nالقيمة الذاتية تضاعف المتجه الذاتي.\n${filler('Other')}` }];
  for (const q of ['what is an eigenvalue', 'Eigenvalues', 'ما هي القيمة الذاتية', 'قيمة ذاتية']) {
    const got = pickExcerpts(m, q, 3_000);
    assert.ok(got.some((g) => g.text.includes('eigenvalue scales')), q);
    assert.ok(got.reduce((n, g) => n + g.text.length, 0) <= 3_000);
  }
  assert.deepEqual(pickExcerpts(m, 'zzz qqq'), []);
});

test('text Postgres would reject is cleaned', () => assert.equal(cleanText('a\u0000b  c\n\n\n\nﬁn'), 'ab c\n\nfin'));

const course: Course = { id: 'c', major: 'engineering', title: 'Math 54', background: '', exam_date: null };
const ch = (o: Partial<Chapter>): Chapter => ({ id: 'x', course_id: 'c', kind: 'chapter', position: 1, title: 'Eigenvalues', summary: '', topics: [], sources: [], likely_on_exam: false, status: 'todo', ...o });
test('a chapter reads its own files, and never claims files that say nothing', () => {
  const mats = [
    { kind: 'notes' as const, name: 'A', content: 'Eigenvalues in file A.' },
    { kind: 'notes' as const, name: 'B', content: 'Eigenvalues in file B.' },
    { kind: 'exam' as const, name: 'Midterm', content: 'Q1. Row reduce.' },
  ];
  const p = chapterPrompt(course, ch({ sources: ['A'] }), [ch({})], mats, 'start');
  assert.ok(p.includes('file A.') && !p.includes('file B.'));
  assert.ok(chapterPrompt(course, ch({ kind: 'past_exam', sources: ['Midterm'] }), [ch({})], mats, 'x').includes('Q1. Row reduce.'));
  assert.ok(chapterPrompt(course, ch({}), [ch({})], [], 'x').includes('do not claim'));
});

test('Arabic drawn letter by letter reads in the right order, with numbers and English intact', () => {
  const drawn = [...'eno kN 14 ةميق'].map((str, i) => ({ str, transform: [1, 0, 0, 1, i * 10, 0], width: 9, hasEOL: false }));
  assert.equal(pdfItemsToText(drawn), 'قيمة eno kN 14');
  assert.equal(pdfItemsToText([{ str: 'Load', transform: [1, 0, 0, 1, 0, 0], width: 9, hasEOL: true }, { str: '3 kN', transform: [1, 0, 0, 1, 0, 9], width: 9, hasEOL: false }]), 'Load\n3 kN');
});
