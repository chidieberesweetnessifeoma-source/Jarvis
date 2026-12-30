// Pulls the words out of office documents. Word, PowerPoint, Excel and OpenDocument files are zipped XML.
import { unzipSync, strFromU8 } from 'fflate';

const MAX_UNPACKED = 40 * 1024 * 1024; // refuses "zip bombs"
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, e) => {
  if (e[0] !== '#') return entities[e] ?? all;
  const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return code <= 0x10ffff ? String.fromCodePoint(code) : all;
});

function unpack(bytes, wanted) {
  let total = 0;
  const files = unzipSync(new Uint8Array(bytes), { filter: (f) => {
    if (!wanted.test(f.name)) return false;
    if ((total += f.originalSize) > MAX_UNPACKED) throw new Error('This document is too large to read.');
    return true;
  } });
  const number = (n) => Number(n.match(/(\d+)\.xml$/)?.[1] ?? 0);
  return Object.keys(files).sort((a, b) => number(a) - number(b) || b.localeCompare(a)).map((name) => ({ name, xml: strFromU8(files[name]) }));
}

/** Word and PowerPoint: keep the text runs, and turn paragraph ends into new lines. */
const runs = (xml) => decode([...xml.matchAll(/<(?:w|a):t(?:\s[^>]*)?>([^<]*)<\/(?:w|a):t>|(<\/(?:w|a):p>|<w:br\/>|<a:br\/?>)|(<w:tab\/>)/g)]
  .map((m) => m[1] ?? (m[2] ? '\n' : '\t')).join(''));

function spreadsheet(bytes) {
  const parts = unpack(bytes, /^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/);
  const texts = (xml) => decode([...xml.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => m[1]).join(''));
  const shared = [...(parts.find((p) => p.name.endsWith('sharedStrings.xml'))?.xml ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));
  return parts.filter((p) => p.name.includes('worksheets')).map((sheet, i) => `Sheet ${i + 1}\n` + [...sheet.xml.matchAll(/<row\b[^>]*?(?<!\/)>([\s\S]*?)<\/row>/g)].map((row) =>
    [...row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(([, attrs, inner = '']) => {
      const value = inner.match(/<v>([^<]*)<\/v>/)?.[1] ?? '';
      return /t="s"/.test(attrs) ? shared[Number(value)] ?? '' : /t="inlineStr"/.test(attrs) ? texts(inner) : decode(value);
    }).join('\t')).join('\n')).join('\n\n');
}

const openDocument = (bytes) => unpack(bytes, /^content\.xml$/).map(({ xml }) => decode(xml
  .replace(/<text:tab\/>|<\/table:table-cell>/g, '\t').replace(/<text:line-break\/>|<\/text:(?:p|h)>|<\/table:table-row>/g, '\n').replace(/<text:s\b[^>]*\/>/g, ' ')
  .replace(/<[^>]*>/g, ''))).join('\n');

/** Rich text: drop formatting commands and the font and colour tables. */
function richText(source) {
  let out = '', depth = 0, skipFrom = 0;
  const token = /\\'([0-9a-f]{2})|\\u(-?\d+) ?\??|\\([a-z]+)(-?\d+)? ?|\\([^a-z])|([{}])|[\r\n]+|([^\\{}\r\n]+)/gi;
  for (const [, hex, uni, word, , symbol, brace, plain] of source.matchAll(token)) {
    if (brace === '{') depth++;
    else if (brace === '}') { if (depth === skipFrom) skipFrom = 0; depth--; }
    else if (symbol === '*' || /^(fonttbl|colortbl|stylesheet|info|pict|header|footer)$/.test(word ?? '')) skipFrom ||= depth;
    else if (skipFrom) continue;
    else if (hex) out += String.fromCharCode(parseInt(hex, 16));
    else if (uni) out += String.fromCharCode((Number(uni) + 65536) % 65536);
    else if (word === 'par' || word === 'line') out += '\n';
    else if (word === 'tab') out += '\t';
    else if (symbol && '\\{}'.includes(symbol)) out += symbol;
    else if (plain) out += plain;
  }
  return out;
}

export function extractText(ext, bytes) {
  const read = {
    docx: () => unpack(bytes, /^word\/(document|footnotes|endnotes)\.xml$/).map((p) => runs(p.xml)).join('\n'),
    pptx: () => unpack(bytes, /^ppt\/(slides\/slide|notesSlides\/notesSlide)\d+\.xml$/).map((p) => `${p.name.includes('notes') ? 'Notes' : 'Slide'}\n${runs(p.xml)}`).join('\n'),
    xlsx: () => spreadsheet(bytes),
    odt: () => openDocument(bytes), odp: () => openDocument(bytes), ods: () => openDocument(bytes),
    rtf: () => richText(bytes.toString('latin1')),
  }[ext] ?? (() => bytes.toString('utf8'));
  return read().replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
