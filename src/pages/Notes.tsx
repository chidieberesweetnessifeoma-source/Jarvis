import { useState } from 'react';
import { Pin, Trash2 } from 'lucide-react';
import { db, type Row } from '../lib/data';
import { when, type Act } from '../lib/format';
import Attachments from '../components/Attachments';
import Editor, { type Field } from '../components/Editor';
import { generate, shrinkPhoto } from '../lib/assist';
import { supabase } from '../lib/data';

export default function Notes({ data, act }: { data: Record<string, Row[]>; act: Act }) {
  const { notes = [], folders = [] } = data;
  const [folder, setFolder] = useState('');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const [reading, setReading] = useState(false);
  const [photo, setPhoto] = useState<{ title: string; body: string } | null>(null);
  const [problem, setProblem] = useState('');
  async function readPhoto(file: File) {
    setReading(true); setProblem(''); setPhoto(null);
    try {
      const { text } = await generate({ kind: 'photo', mime: 'image/jpeg', image: await shrinkPhoto(file) });
      setPhoto({ title: `Photo notes, ${new Date().toLocaleDateString([], { dateStyle: 'medium' })}`, body: text });
    } catch (e) { setProblem((e as Error).message); }
    setReading(false);
  }
  const fields: Field[] = [
    { name: 'title', label: 'Title', required: true },
    { name: 'folder_id', label: 'Folder', type: 'select', options: [['', 'No folder'], ...folders.map((f): [string, string] => [f.id, f.name])] },
    { name: 'tags', label: 'Tags (comma separated)', type: 'tags' },
    { name: 'body', label: 'Note', type: 'area' },
  ];
  const q = query.toLowerCase();
  const shown = notes.filter((n) => (!folder || n.folder_id === folder) && `${n.title} ${n.body} ${(n.tags ?? []).join(' ')}`.toLowerCase().includes(q))
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  const newFolder = () => { const name = prompt('Folder name')?.trim().slice(0, 60); if (name) act(() => db.insert('folders', { name })); };
  const deleteFolder = async () => { if (confirm('Delete this folder? Its notes are kept.') && await act(async () => {
    for (const n of notes.filter((x) => x.folder_id === folder)) await db.update('notes', n.id, { folder_id: null });
    await db.remove('folders', folder);
  })) setFolder(''); };
  const ask = (n: Row) => { try { sessionStorage.setItem('jarvis:draft', `Summarise my note titled "${n.title}"`); } catch { /* box stays empty */ } location.hash = '/chat'; };

  return (
    <>
      <p className="muted">JARVIS can read your notes when you ask about them, and Gemini's free tier may use what it reads. Tag a note <b>private</b> to hide it from JARVIS.</p>
      <div className="row actions">
        <button className="primary" onClick={() => setEditing('new')}>New note</button>
        <select value={folder} onChange={(e) => setFolder(e.target.value)} aria-label="Folder"><option value="">All folders</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
        {supabase && <label className="button">{reading ? 'Reading photo…' : 'Photo to notes'}<input type="file" accept="image/*" hidden disabled={reading} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) readPhoto(file); }} /></label>}
        <button onClick={newFolder}>New folder</button>{folder && <button onClick={deleteFolder}>Delete folder</button>}
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search notes and tags" aria-label="Search notes" />
      </div>
      {editing && <section className="card"><Editor key={editing === 'new' ? 'new' : editing.id} fields={fields} submit="Save note" onCancel={() => setEditing(null)}
        initial={editing === 'new' ? { folder_id: folder } : { ...editing, folder_id: editing.folder_id ?? '' }}
        onSave={async (v) => { const ok = await act(() => (editing === 'new' ? db.insert('notes', { ...v, pinned: false }) : db.update('notes', editing.id, v))); if (ok) setEditing(null); return ok; }} /></section>}
      {problem && <div className="banner bad" role="alert">{problem}</div>}
      {photo && <section className="card"><h2>Check the text against your photo</h2><p className="muted">Handwriting can be misread. The photo is sent to Gemini's free tier and is not stored by JARVIS.</p>
        <Editor key={photo.body} fields={fields} initial={{ ...photo, folder_id: folder }} submit="Save note" onCancel={() => setPhoto(null)}
          onSave={async (v) => { const ok = await act(() => db.insert('notes', { ...v, pinned: false })); if (ok) setPhoto(null); return ok; }} /></section>}
      {!shown.length && <p className="muted">No notes to show.</p>}
      <div className="grid">{shown.map((n) => <article className="card" key={n.id}>
        <h2>{n.pinned && '📌 '}{n.title}</h2>
        <p className="notebody">{n.body}</p>
        <small>{when(n.created_at)}{n.tags?.length ? ` · ${n.tags.map((t: string) => `#${t}`).join(' ')}` : ''}</small>
        <Attachments files={data.uploaded_files ?? []} link={{ note_id: n.id }} act={act} />
        <div className="row">
          <button onClick={() => { setEditing(n); scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button>
          <button aria-pressed={!!n.pinned} onClick={() => act(() => db.update('notes', n.id, { pinned: !n.pinned }))}><Pin size={16} />{n.pinned ? 'Unpin' : 'Pin'}</button>
          <button onClick={() => ask(n)}>Ask JARVIS</button>
          <button aria-label={`Delete ${n.title}`} onClick={() => confirm(`Delete “${n.title}”?`) && act(() => db.remove('notes', n.id))}><Trash2 size={16} /></button>
        </div></article>)}</div>
    </>
  );
}
