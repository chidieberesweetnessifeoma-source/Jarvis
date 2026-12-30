import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { expect, test } from 'vitest';
import { extractText } from '../server/extract.js';
import { TYPES } from '../shared/formats.js';
import { checkFile } from '../src/lib/files';

const zip = (files: Record<string, string>) => Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))));

test('Word: paragraphs, tabs and symbols survive; tab settings do not add text', () => {
  const xml = '<w:document><w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="1"/></w:tabs></w:pPr><w:r><w:t>Offer &amp; </w:t></w:r><w:r><w:t xml:space="preserve">acceptance</w:t></w:r></w:p><w:p><w:r><w:t>A</w:t><w:tab/><w:t>B</w:t></w:r></w:p></w:document>';
  expect(extractText('docx', zip({ 'word/document.xml': xml }))).toBe('Offer & acceptance\nA\tB');
});
test('PowerPoint slides stay in order', () => {
  const slide = (t: string) => `<p:sld><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:sld>`;
  const text = extractText('pptx', zip({ 'ppt/slides/slide10.xml': slide('ten'), 'ppt/slides/slide2.xml': slide('two') }));
  expect(text.indexOf('two')).toBeLessThan(text.indexOf('ten'));
});
test('Excel rows read shared, inline and number cells, skipping empty ones', () => {
  const text = extractText('xlsx', zip({
    'xl/sharedStrings.xml': '<sst><si><t>Course</t></si><si><r><t>Con</t></r><r><t>tract</t></r></si></sst>',
    'xl/worksheets/sheet1.xml': '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" s="1"/><c r="C1" t="s"><v>1</v></c></row><row r="2"/><row r="3"><c t="inlineStr"><is><t>x</t></is></c><c><v>70</v></c></row></sheetData>' }));
  expect(text).toBe('Sheet 1\nCourse\t\tContract\nx\t70');
});
test('OpenDocument and rich text', () => {
  expect(extractText('odt', zip({ 'content.xml': '<office:text><text:h>Tort</text:h><text:p>Duty<text:s/>of <text:span>care</text:span></text:p></office:text>' }))).toBe('Tort\nDuty of care');
  expect(extractText('rtf', Buffer.from('{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}{\\*\\generator X;}\\f0 Caf\\\'e9 \\b law\\b0\\par Two \\{x\\}}'))).toBe('Café law\nTwo {x}');
});
test('damaged and oversized files are refused', () => {
  expect(() => extractText('docx', Buffer.from('not a zip'))).toThrow();
  expect(() => extractText('docx', zip({ 'word/document.xml': ' '.repeat(41 * 1024 * 1024) }))).toThrow('too large');
});
test('every accepted type is allowed by storage, and old formats are explained', () => {
  const sql = readFileSync('supabase/migrations/0005_formats.sql', 'utf8');
  for (const type of Object.values(TYPES)) expect(sql).toContain(`'${type}'`);
  expect(checkFile({ name: 'A.DOCX', size: 5 })).toBe(TYPES.docx);
  expect(() => checkFile({ name: 'a.doc', size: 5 })).toThrow('old Office');
  expect(() => checkFile({ name: 'a.constructor', size: 5 })).toThrow('Allowed');
});
