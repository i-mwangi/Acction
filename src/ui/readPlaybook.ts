import mammoth from 'mammoth';
import JSZip from 'jszip';
import { proposeIcp } from '../engine/knowledge';

const textName = /\.(txt|md|csv)$/i;
const slideName = /^ppt\/slides\/slide\d+\.xml$/;
export async function readPlaybookFile(file: File): Promise<{ text: string; columns: number }> {
  if (file.size > 8_000_000) throw new Error('File is over 8 MB');
  const data = await file.arrayBuffer();
  const name = file.name.toLowerCase();
  let text = '';
  if (name.endsWith('.pdf')) text = await readPdf(data);
  else if (name.endsWith('.docx')) text = await readDocx(data);
  else if (name.endsWith('.pptx')) text = await readPptx(data);
  else if (textName.test(name) || file.type.startsWith('text/')) text = new TextDecoder().decode(data);
  else throw new Error('Use a PDF, Word, PowerPoint, Markdown, or text file');
  text = text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 20_000);
  if (!text) throw new Error('No readable text in this file');
  const fields = proposeIcp(text);
  return { text, columns: Object.values(fields).reduce((sum, values) => sum + values.length, 0) };
}
async function readDocx(data: ArrayBuffer): Promise<string> {
  const result = typeof Buffer === 'undefined' ? await mammoth.extractRawText({ arrayBuffer: data }) : await mammoth.extractRawText({ buffer: Buffer.from(data) });
  return result.value;
}
async function readPptx(data: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(data);
  const names = Object.keys(zip.files).filter(name => slideName.test(name)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const slides = await Promise.all(names.slice(0, 40).map(async name => xmlText(await zip.files[name].async('string'))));
  return slides.filter(Boolean).join('\n');
}
async function readPdf(data: ArrayBuffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  if (typeof window !== 'undefined') {
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  }
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const pages: string[] = [];
  for (let number = 1; number <= Math.min(doc.numPages, 20); number += 1) {
    const page = await doc.getPage(number);
    const content = await page.getTextContent();
    pages.push(content.items.map(item => 'str' in item ? item.str : '').join(' '));
  }
  return pages.join('\n');
}
function xmlText(xml: string): string {
  return xml.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
}
