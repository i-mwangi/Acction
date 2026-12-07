import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { readPlaybookFile } from '../src/ui/readPlaybook';

test('playbook upload reads Word, PowerPoint, and text notes', async () => {
  const docx = new JSZip();
  docx.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  docx.file('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Target industries: Manufacturing. The buyer is a plant manager.</w:t></w:r></w:p></w:body></w:document>');
  const word = new File([await docx.generateAsync({ type: 'arraybuffer' })], 'Sales Playbook.docx');
  const wordRead = await readPlaybookFile(word);
  assert.match(wordRead.text, /Manufacturing/);
  assert.match(wordRead.text, /plant manager/);
  assert.ok(wordRead.columns >= 1);

  const deck = new JSZip();
  deck.file('ppt/slides/slide1.xml', '<p:sld><a:t>The pain is unplanned downtime</a:t></p:sld>');
  const slides = new File([await deck.generateAsync({ type: 'arraybuffer' })], 'Product Overview.pptx');
  const slideRead = await readPlaybookFile(slides);
  assert.match(slideRead.text, /unplanned downtime/);
  assert.equal(slideRead.columns, 1);

  const notes = new File(['We sell refrigeration software to food manufacturers with 50-1000 employees.'], 'ICP Definition.md');
  const noteRead = await readPlaybookFile(notes);
  assert.ok(noteRead.columns >= 3);
  await assert.rejects(readPlaybookFile(new File(['x'], 'photo.png')), /PDF, Word, PowerPoint/);
});
