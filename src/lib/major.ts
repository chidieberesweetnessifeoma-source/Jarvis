import { supabase } from './data';
import { makeDocx } from '../../shared/docx';

export async function major(body: Record<string, unknown>) {
  if (!supabase) throw new Error('This needs sign-in.');
  if (!navigator.onLine) throw new Error('This needs internet.');
  const { data } = await supabase.auth.getSession();
  const res = await fetch('/api/major', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${data.session?.access_token}` }, body: JSON.stringify(body) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error ?? `Server error ${res.status}`);
  return out;
}

export function downloadWord(name: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([makeDocx(text) as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
  a.download = `${name.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 60) || 'document'}.docx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
