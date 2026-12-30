import { supabase, type Row } from './data';
import { TYPES, extension } from '../../shared/formats';

export const ACCEPT = Object.keys(TYPES).map((e) => `.${e}`).join(',');
export const readable = (name: string) => Object.hasOwn(TYPES, extension(name));
const fail = (m: string) => new Error(/mime type/i.test(m) ? 'This file type needs one setup step: run 0005_formats.sql in Supabase.' : /bucket|schema cache|column/i.test(m) ? 'File storage is not set up yet. Run 0002_files.sql in Supabase.' : m);

export function checkFile(f: { name: string; size: number }) {
  const ext = extension(f.name);
  if (/^(doc|ppt|xls)$/.test(ext)) throw new Error('This is an old Office format. Open it, save it as .docx, .pptx or .xlsx (or PDF), then upload.');
  if (!readable(f.name)) throw new Error('Allowed: PDF, Word, PowerPoint, Excel, OpenDocument, RTF, TXT, Markdown, CSV and pictures.');
  if (!f.size || f.size > 10 * 1024 * 1024) throw new Error('Files must be between 1 byte and 10 MB.');
  return TYPES[ext];
}

export async function upload(file: File, links: Record<string, string | null> = {}) {
  const type = checkFile(file);
  const { data } = await supabase!.auth.getUser();
  const path = `${data.user!.id}/${crypto.randomUUID()}.${extension(file.name)}`;
  const stored = await supabase!.storage.from('files').upload(path, new Blob([file], { type }), { contentType: type });
  if (stored.error) throw fail(stored.error.message);
  const row = await supabase!.from('uploaded_files').insert({ name: file.name.slice(0, 200), storage_path: path, mime_type: type, size_bytes: file.size, ...links });
  if (row.error) { await supabase!.storage.from('files').remove([path]); throw fail(row.error.message); }
}

export async function openFile(f: Row) {
  const tab = window.open('', '_blank'); // opened during the tap, or iPad blocks it
  const { data, error } = await supabase!.storage.from('files').createSignedUrl(f.storage_path, 300);
  if (error) { tab?.close(); throw fail(error.message); }
  if (tab) { tab.opener = null; tab.location.href = data.signedUrl; } else location.href = data.signedUrl;
}

export async function removeFile(f: Row) {
  const stored = await supabase!.storage.from('files').remove([f.storage_path]);
  if (stored.error) throw fail(stored.error.message);
  const row = await supabase!.from('uploaded_files').delete().eq('id', f.id);
  if (row.error) throw new Error(row.error.message);
}
