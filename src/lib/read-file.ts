import { MAX_MATERIAL_CHARS } from './course-types';
import { cleanText, pdfItemsToText } from './materials';

/** Read a PDF or text file inside the browser. Only its text is ever sent. Throws a message the student can act on. */
export async function readMaterial(file: File): Promise<{ text: string; cut: boolean }> {
  let text: string;
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') text = await readPdf(file);
  else if (/\.(txt|md|csv|tex)$/i.test(file.name)) text = cleanText(await file.text());
  else throw new Error(`${file.name}: save it as a PDF first, then add it.`);
  if (!text) throw new Error(`${file.name}: no text found in this file.`);
  return { text: text.slice(0, MAX_MATERIAL_CHARS), cut: text.length > MAX_MATERIAL_CHARS };
}

async function readPdf(file: File): Promise<string> {
  // The "legacy" build runs on older phones too. Loaded only when a PDF is chosen.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    throw new Error(`${file.name}: ${(e as Error).name === 'PasswordException' ? 'this PDF is locked with a password.' : 'this PDF could not be opened.'}`);
  }
  try {
    let out = '';
    let read = 0;
    for (let n = 1; n <= doc.numPages && out.length <= MAX_MATERIAL_CHARS; n++, read++) {
      const page = await doc.getPage(n);
      const { items } = await page.getTextContent();
      out += `${pdfItemsToText(items.filter((i) => 'str' in i))}\n\n`;
      page.cleanup();
    }
    const text = cleanText(out);
    if (text.length < read * 40) throw new Error(`${file.name}: this looks like a scan, so there is no text to read. Use a PDF exported from the original file.`);
    return text;
  } finally {
    await task.destroy();
  }
}
