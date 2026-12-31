import { useState } from 'react';
import { db, missing, supabase, type Row } from '../lib/data';
import type { Act } from '../lib/format';
import { major } from '../lib/major';

export default function PastQuestions({ data, act }: { data: Record<string, Row[]>; act: Act }) {
  const files = data.uploaded_files ?? [], reports = data.past_reports ?? [];
  const [chosen, setChosen] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [openId, setOpenId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (!supabase) return <section className="card"><p>The analyser needs sign-in.</p></section>;
  if (missing.has('past_reports')) return <div className="banner bad" role="alert">One setup step is left: run <code>0010_missions.sql</code> in Supabase, then reload.</div>;

  async function analyse() {
    setBusy(true); setMessage('');
    try {
      const report = await major({ action: 'past-papers', fileIds: chosen, text });
      const id = crypto.randomUUID();
      if (await act(() => db.insert('past_reports', { id, title: title.trim() || 'Past papers', report }))) { setOpenId(id); setChosen([]); setText(''); setTitle(''); }
    } catch (e) { setMessage((e as Error).message); }
    setBusy(false);
  }
  const open = reports.find((r) => r.id === openId);
  return (
    <>
      <section className="card"><h2>Add past papers</h2>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Course, e.g. Law of Contract" aria-label="Course" />
        <p className="muted">Choose up to 6 papers you uploaded in File Manager, or paste questions.</p>
        <ul className="tasks">{files.map((f) => <li key={f.id}><label><input type="checkbox" checked={chosen.includes(f.id)} disabled={!chosen.includes(f.id) && chosen.length >= 6} onChange={(e) => setChosen(e.target.checked ? [...chosen, f.id] : chosen.filter((x) => x !== f.id))} /> {f.name}</label></li>)}</ul>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={60000} placeholder="Or paste questions here" aria-label="Pasted questions" />
        <button className="primary" disabled={busy || (!chosen.length && text.trim().length < 80)} onClick={analyse}>{busy ? 'Reading the papers…' : 'Find the patterns'}</button>
        {message && <p role="status">{message}</p>}
      </section>
      <section className="card"><h2>Reports</h2>{!reports.length && <p className="muted">No reports yet.</p>}
        <ul className="tasks">{reports.map((r) => <li key={r.id}><span>{r.title}<small>{r.report.total} paper{r.report.total === 1 ? '' : 's'} · {new Date(r.created_at).toLocaleDateString()}</small></span>
          <span className="row"><button onClick={() => setOpenId(r.id === openId ? '' : r.id)}>{r.id === openId ? 'Close' : 'Open'}</button><button onClick={() => confirm(`Delete “${r.title}”?`) && act(() => db.remove('past_reports', r.id))}>Delete</button></span></li>)}</ul></section>
      {open && <>
        <section className="card"><h2>Topics that keep coming up</h2>
          <p className="muted">This shows what was asked before, not what will be asked. Revise the whole syllabus.</p>
          <ul className="tasks">{open.report.topics.map((t: Row) => <li key={t.topic}><span>{t.topic}: in {t.papers.length} of {open.report.total}<small>{t.example}</small><small>{t.notes.length ? `Your material: ${t.notes.join('; ')}` : 'Nothing saved on this yet'}</small></span></li>)}</ul>
          {open.report.pattern && <p>{open.report.pattern}</p>}
        </section>
        {open.report.mock.length > 0 && <section className="card"><h2>Mock in the same style</h2>
          <ol>{open.report.mock.map((q: Row, i: number) => <li key={i}>{q.question} <small>({q.marks} marks)</small></li>)}</ol>
          <button onClick={async () => { if (await act(() => db.insert('mock_exams', { title: `${open.title}: mock`.slice(0, 200), minutes: 60, questions: open.report.mock }))) setMessage('Sent to Exam Hall.'); }}>Send to Exam Hall</button>
        </section>}
      </>}
    </>
  );
}
