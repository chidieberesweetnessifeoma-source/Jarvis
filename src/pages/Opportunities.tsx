import { useState, type FormEvent } from 'react';
import { db, missing, type Row } from '../lib/data';
import type { Act } from '../lib/format';
import { downloadWord, major } from '../lib/major';
import { localDate } from '../lib/logic';
import Editor, { type Field } from '../components/Editor';
import { cvText, CV_FIELDS, reminderAt } from '../lib/opportunity';
import type { Health } from '../App';

const KINDS = ['Scholarship', 'Internship', 'Moot or competition', 'Other'];
const STATUSES = ['Saved', 'Applying', 'Applied', 'Won', 'Closed'];
const FIELDS: Field[] = [
  { name: 'title', label: 'Name', required: true }, { name: 'kind', label: 'Type', type: 'select', options: KINDS.map((k) => [k, k]) },
  { name: 'organisation', label: 'Organisation' }, { name: 'url', label: 'Web address' }, { name: 'deadline', label: 'Deadline', type: 'date' },
  { name: 'status', label: 'Status', type: 'select', options: STATUSES.map((k) => [k, k]) }, { name: 'notes', label: 'Notes', type: 'area' },
];

export default function Opportunities({ data, act, health }: { data: Record<string, Row[]>; act: Act; health: Health }) {
  const items = [...(data.opportunities ?? [])].sort((a, b) => String(a.deadline ?? '9999').localeCompare(String(b.deadline ?? '9999')));
  const cv = (data.writings ?? []).find((w) => w.kind === 'cv');
  const [editing, setEditing] = useState<Record<string, any> | null>(null);
  const [results, setResults] = useState<{ title: string; url: string; snippet: string; kind: string }[]>([]);
  const [showCv, setShowCv] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const today = localDate();
  let saved: Record<string, string> = {};
  try { saved = JSON.parse(cv?.body || '{}'); } catch { /* start a fresh CV */ }

  /** Saves the record and keeps one reminder, three days before the deadline, in step with it. */
  async function keep(v: Record<string, any>) {
    if (v.url && !/^https?:\/\//i.test(v.url)) return 'The web address must start with http:// or https://';
    const old = editing?.id ? editing : null, at = reminderAt(v.deadline, v.status);
    const reminder = at ? crypto.randomUUID() : null;
    const ok = await act(async () => {
      const values = { ...v, notes: v.notes ?? '', reminder_id: reminder };
      if (old) await db.update('opportunities', old.id, values); else await db.insert('opportunities', values);
      if (old?.reminder_id) await db.remove('reminders', old.reminder_id);
      if (reminder) await db.insert('reminders', { id: reminder, title: `Deadline ${v.deadline}: ${v.title}`.slice(0, 200), remind_at: at, done: false });
    });
    if (ok) { setEditing(null); setMessage(reminder ? 'Saved, with a reminder three days before the deadline.' : 'Saved.'); }
    return ok;
  }
  const remove = (o: Row) => confirm(`Delete “${o.title}”?`) && act(async () => { await db.remove('opportunities', o.id); if (o.reminder_id) await db.remove('reminders', o.reminder_id); });
  async function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget), kind = String(f.get('kind'));
    setBusy(true); setMessage(''); setResults([]);
    try { setResults((await major({ action: 'opportunities', kind, field: f.get('field') })).results.map((r: any) => ({ ...r, kind }))); }
    catch (err) { setMessage((err as Error).message); }
    setBusy(false);
  }
  async function saveCv(v: Record<string, any>) {
    const body = JSON.stringify(v);
    const ok = await act(() => (cv ? db.update('writings', cv.id, { body }) : db.insert('writings', { kind: 'cv', title: 'My CV', brief: '', body })));
    if (ok) setMessage('CV saved.');
    return false; // keep what was typed on screen
  }

  return (
    <>
      {missing.has('opportunities') && <div className="banner bad" role="alert">One setup step is left: run <code>0007_major.sql</code> in Supabase, then reload.</div>}
      <div className="row actions"><button className="primary" onClick={() => { setMessage(''); setEditing({}); }}>Add opportunity</button><button onClick={() => setShowCv(!showCv)}>{showCv ? 'Close CV' : 'My CV'}</button></div>
      {message && <p role="status">{message}</p>}
      {editing && <section className="card"><Editor key={editing.id ?? editing.url ?? 'new'} fields={FIELDS} initial={editing} submit="Save" onSave={keep} onCancel={() => setEditing(null)} /></section>}
      {showCv && <section className="card"><h2>CV builder</h2><p className="muted">Save before exporting. The Word file holds what you saved.</p>
        <Editor key={cv?.id ?? 'new-cv'} fields={CV_FIELDS} initial={saved} submit="Save CV" onSave={saveCv} />
        {cv && <button onClick={() => downloadWord('My CV', cvText(saved))}>Export CV to Word</button>}</section>}
      <section className="card"><h2>Tracking</h2>{!items.length && <p className="muted">Nothing saved yet.</p>}
        <ul className="tasks">{items.map((o) => <li key={o.id}>
          <span>{o.title}<small>{[o.kind, o.organisation, o.status, o.deadline && (o.deadline < today ? `Deadline passed ${o.deadline}` : `Due ${o.deadline}`)].filter(Boolean).join(' · ')}</small></span>
          <span className="row">{/^https?:\/\//i.test(o.url ?? '') && <a className="button" href={o.url} target="_blank" rel="noopener noreferrer">Visit</a>}
            <button onClick={() => setEditing(o)}>Edit</button><button onClick={() => remove(o)}>Delete</button></span></li>)}</ul>
      </section>
      <form className="card editor" onSubmit={search}><h2 className="wide">Find opportunities</h2>
        <label>Looking for<select name="kind">{KINDS.slice(0, 3).map((k) => <option key={k}>{k}</option>)}</select></label>
        <label>Area of law (optional)<input name="field" maxLength={100} placeholder="e.g. maritime" /></label>
        <div className="wide"><button className="primary" disabled={busy || (typeof health === 'object' && !health.searchKey)}>{busy ? 'Searching…' : 'Search the web'}</button></div>
        {typeof health === 'object' && !health.searchKey && <p className="muted wide">Searching needs TAVILY_API_KEY in Vercel. Adding your own works now.</p>}
      </form>
      {!!results.length && <section className="card"><h2>Results</h2><p className="muted">Unchecked web results. Confirm eligibility and the deadline on the official page, and never pay to apply without checking it is genuine.</p>
        <ul className="tasks">{results.map((r) => <li key={r.url}><span><a href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a><small>{r.snippet}</small></span>
          <button onClick={() => { setEditing({ title: r.title.slice(0, 200), url: r.url, kind: r.kind }); scrollTo({ top: 0, behavior: 'smooth' }); }}>Track</button></li>)}</ul></section>}
    </>
  );
}
