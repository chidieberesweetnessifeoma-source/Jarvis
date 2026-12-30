import { useEffect, useRef, useState, type FormEvent } from 'react';
import { db, missing, supabase, type Row } from '../lib/data';
import { when, type Act } from '../lib/format';
import { downloadWord, major } from '../lib/major';

export default function Writing({ data, act }: { data: Record<string, Row[]>; act: Act }) {
  const pieces = (data.writings ?? []).filter((w) => w.kind === 'assignment');
  const [openId, setOpenId] = useState('');
  const open = pieces.find((w) => w.id === openId);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const title = String(new FormData(e.currentTarget).get('title')).trim(), id = crypto.randomUUID();
    if (title && await act(() => db.insert('writings', { id, kind: 'assignment', title, brief: '', body: '' }))) setOpenId(id);
  }
  if (open) return <Draft key={open.id} piece={open} act={act} back={() => setOpenId('')} />;
  return (
    <>
      {missing.has('writings') && <div className="banner bad" role="alert">One setup step is left: run <code>0007_major.sql</code> in Supabase, then reload.</div>}
      <form className="card row" onSubmit={create}><input name="title" required maxLength={200} placeholder="Title of your assignment" aria-label="Title" /><button className="primary">Start writing</button></form>
      <section className="card"><h2>Your drafts</h2>{!pieces.length && <p className="muted">No drafts yet.</p>}
        <ul className="tasks">{pieces.map((w) => <li key={w.id}><span>{w.title}<small>{when(w.created_at)}</small></span>
          <span className="row"><button onClick={() => setOpenId(w.id)}>Open</button><button onClick={() => confirm(`Delete “${w.title}”?`) && act(() => db.remove('writings', w.id))}>Delete</button></span></li>)}</ul>
      </section>
    </>
  );
}

function Draft({ piece, act, back }: { piece: Row; act: Act; back: () => void }) {
  // Unsaved typing is kept on this device, so leaving the page cannot lose it.
  const spare = `jarvis:writing:${piece.id}`;
  const [start] = useState<{ brief: string; body: string }>(() => { try { const v = JSON.parse(localStorage.getItem(spare) || 'null'); if (v) return v; } catch { /* use the saved copy */ } return { brief: piece.brief, body: piece.body }; });
  const [brief, setBrief] = useState(start.brief);
  const [body, setBody] = useState(start.body);
  const [style, setStyle] = useState('NALT');
  const [advice, setAdvice] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const saved = useRef({ brief: piece.brief, body: piece.body });
  const changed = brief !== saved.current.brief || body !== saved.current.body;

  useEffect(() => {
    try { if (changed) localStorage.setItem(spare, JSON.stringify({ brief, body })); } catch { /* press Save */ }
  }, [brief, body, changed]);

  async function save() {
    if (await act(() => db.update('writings', piece.id, { brief, body }))) { saved.current = { brief, body }; try { localStorage.removeItem(spare); } catch { /* harmless */ } setMessage('Saved.'); return true; }
    return false;
  }
  async function help(task: 'plan' | 'feedback' | 'citations') {
    setBusy(task); setMessage(''); setAdvice('');
    if (!changed || await save()) {
      try { setAdvice((await major({ action: 'writing', task, title: piece.title, brief, body, style })).text); }
      catch (err) { setMessage((err as Error).message); }
    }
    setBusy('');
  }
  const words = body.trim() ? body.trim().split(/\s+/).length : 0;
  return (
    <>
      <div className="row actions"><button onClick={async () => { if (!changed || await save()) back(); }}>All drafts</button><button className="primary" onClick={save} disabled={!changed}>Save</button>
        <button onClick={() => downloadWord(piece.title, `# ${piece.title}\n\n${body}`)}>Export to Word</button></div>
      <section className="card editor"><h2 className="wide">{piece.title}</h2>
        <label className="wide">The question or instructions<textarea rows={3} maxLength={8000} value={brief} onChange={(e) => setBrief(e.target.value)} /></label>
        <label className="wide">Your draft ({words} words{changed ? ', not saved' : ''}). Start a line with “# ” for a heading.<textarea rows={18} maxLength={60000} value={body} onChange={(e) => setBody(e.target.value)} /></label>
        <label>Citation style<select value={style} onChange={(e) => setStyle(e.target.value)}><option>NALT</option><option>OSCOLA</option></select></label>
        <div className="row wide">
          <button disabled={!!busy} onClick={() => help('plan')}>{busy === 'plan' ? 'Planning…' : 'Plan it'}</button>
          <button disabled={!!busy} onClick={() => help('feedback')}>{busy === 'feedback' ? 'Reading…' : 'Give feedback'}</button>
          <button disabled={!!busy} onClick={() => help('citations')}>{busy === 'citations' ? 'Checking…' : 'Check citations'}</button>
        </div>
      </section>
      <p className="muted">JARVIS helps you plan and improve; the writing stays yours. Check your course rules on AI help. Drafts you ask about go to Gemini's free tier, which may use and review them.</p>
      {!supabase && <p className="muted">AI help needs sign-in.</p>}
      {message && <p role="status">{message}</p>}
      {advice && <section className="card"><h2>Advice</h2><p className="pre">{advice}</p><button onClick={() => setAdvice('')}>Close</button></section>}
    </>
  );
}
