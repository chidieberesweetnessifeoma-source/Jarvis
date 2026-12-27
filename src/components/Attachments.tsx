import { supabase, type Row } from '../lib/data';
import { ACCEPT, openFile, upload } from '../lib/files';
import type { Act } from '../lib/format';

/** Files linked to one assignment or note. */
export default function Attachments({ files, link, act }: { files: Row[]; link: { assignment_id: string } | { note_id: string }; act: Act }) {
  if (!supabase) return null;
  const [key, id] = Object.entries(link)[0];
  return (
    <div className="row">
      {files.filter((f) => f[key] === id).map((f) => <button key={f.id} onClick={() => act(() => openFile(f))}>📎 {f.name}</button>)}
      <label className="button">Attach file<input type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) act(() => upload(f, link)); }} /></label>
    </div>
  );
}
