import { useState } from 'react';
import { db, missing, supabase, type Row } from '../lib/data';
import type { Act } from '../lib/format';
import { major } from '../lib/major';

export default function Contracts({ data, act }: { data: Record<string, Row[]>; act: Act }) {
  const files = data.uploaded_files ?? [], reports = (data.saved_reports ?? []).filter((r) => r.kind === 'contract');
  const [fileId, setFileId] = useState('');
  const [text, setText] = useState('');
  const [side, setSide] = useState('');
  const [openId, setOpenId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (!supabase) return <section className="card"><p>The War Room needs sign-in.</p></section>;
  if (missing.has('saved_reports')) return <div className="banner bad" role="alert">One setup step is left: run <code>0011_anywhere.sql</code> in Supabase, then reload.</div>;

  async function review() {
    setBusy(true); setMessage('');
    try {
      const report = await major({ action: 'contract', fileId, text, side });
      const id = crypto.randomUUID();
      const title = files.find((f) => f.id === fileId)?.name ?? (text.trim().slice(0, 60) || 'Agreement');
      if (await act(() => db.insert('saved_reports', { id, kind: 'contract', title: title.slice(0, 200), report }))) { setOpenId(id); setText(''); setFileId(''); }
    } catch (e) { setMessage((e as Error).message); }
    setBusy(false);
  }
  const open = reports.find((r) => r.id === openId);
  return (
    <>
      <section className="card"><h2>Bring in an agreement</h2>
        <select aria-label="File" value={fileId} onChange={(e) => setFileId(e.target.value)}><option value="">Choose an uploaded file</option>{files.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={100000} placeholder="Or paste the text" aria-label="Agreement text" />
        <input value={side} onChange={(e) => setSide(e.target.value)} maxLength={80} placeholder="Which side are you on? e.g. tenant" aria-label="Your side" />
        <p className="muted">It goes to Gemini's free tier, which may use and review it. Do not upload confidential or other people's agreements. For learning, not legal advice.</p>
        <button className="primary" disabled={busy || (!fileId && text.trim().length < 80)} onClick={review}>{busy ? 'Reading every clause…' : 'Review it'}</button>
        {message && <p role="status">{message}</p>}
      </section>
      <section className="card"><h2>Reviews</h2>{!reports.length && <p className="muted">None yet.</p>}
        <ul className="tasks">{reports.map((r) => <li key={r.id}><span>{r.title}<small>{new Date(r.created_at).toLocaleDateString()}</small></span>
          <span className="row"><button onClick={() => setOpenId(r.id === openId ? '' : r.id)}>{r.id === openId ? 'Close' : 'Open'}</button><button onClick={() => confirm(`Delete “${r.title}”?`) && act(() => db.remove('saved_reports', r.id))}>Delete</button></span></li>)}</ul></section>
      {open && <>
        <section className="card"><h2>In short</h2><p className="pre">{open.report.summary}</p></section>
        <section className="card"><h2>Risks, worst first</h2><ul className="tasks">{open.report.risks.map((x: Row, i: number) => <li key={i}><span><strong className={x.severity === 'high' ? 'bad' : ''}>{x.severity.toUpperCase()}</strong> {x.why}<small>{x.clause}</small><small>Ask: {x.ask}</small></span></li>)}</ul></section>
        <section className="card"><h2>Who must do what</h2><ul className="tasks">{open.report.obligations.map((x: Row, i: number) => <li key={i}><span>{x.who}: {x.what}<small>{x.when}</small></span></li>)}</ul></section>
        {open.report.dates.length > 0 && <section className="card"><h2>Dates</h2><ul className="tasks">{open.report.dates.map((x: Row, i: number) => <li key={i}><span>{x.label}<small>{x.date || 'No fixed date'}</small></span>
          {x.date && <button onClick={async () => { if (await act(() => db.insert('calendar_events', { title: x.label, starts_at: new Date(`${x.date}T09:00`).toISOString() }))) setMessage('Added to your calendar.'); }}>Add to calendar</button>}</li>)}</ul></section>}
        {open.report.missing.length > 0 && <section className="card"><h2>What is missing</h2><ul>{open.report.missing.map((m: string, i: number) => <li key={i}>{m}</li>)}</ul></section>}
      </>}
    </>
  );
}
