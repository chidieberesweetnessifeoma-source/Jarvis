import { useEffect, useState, type FormEvent } from 'react';
import { db, missing, supabase, type Row } from '../lib/data';
import type { Act } from '../lib/format';
import { linked } from '../components/linked';
import { downloadWord } from '../lib/major';

const STAGES = ['Finding the gaps', 'Writing your revision pack', 'Making flashcards', 'Setting a mock exam'];

export default function Missions({ data, act, changed }: { data: Record<string, Row[]>; act: Act; changed: () => void }) {
  const missions = data.missions ?? [];
  const busy = missions.some((m) => m.status === 'Queued' || m.status === 'Working');
  const [goal, setGoal] = useState('');
  const [openId, setOpenId] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => { if (!busy) return; const t = setInterval(changed, 20_000); return () => clearInterval(t); }, [busy, changed]);
  if (!supabase) return <section className="card"><p>Mission Mode needs sign-in.</p></section>;
  if (missing.has('missions')) return <div className="banner bad" role="alert">One setup step is left: run <code>0010_missions.sql</code> in Supabase, then reload.</div>;

  async function order(e: FormEvent) {
    e.preventDefault();
    if (await act(() => db.insert('missions', { goal: goal.trim() }))) setGoal('');
  }
  async function saveCards(m: Row) {
    for (const c of m.results.cards) if (!(await act(() => db.insert('flashcards', { deck: m.goal.slice(0, 80), front: c.front, back: c.back })))) return;
    setMessage(`${m.results.cards.length} flashcards saved in Revision Centre.`);
  }
  async function saveMock(m: Row) {
    if (await act(() => db.insert('mock_exams', { title: m.goal.slice(0, 200), minutes: 60, questions: m.results.mock }))) setMessage('Mock saved. Sit it in Exam Hall.');
  }
  const open = missions.find((m) => m.id === openId);
  return (
    <>
      <form className="card row" onSubmit={order}>
        <input value={goal} onChange={(e) => setGoal(e.target.value)} minLength={3} maxLength={400} required placeholder="Get me ready for Friday's contract test" aria-label="Your order" />
        <button className="primary">Start mission</button>
      </form>
      <p className="muted">It runs even when JARVIS is closed, using your notes (not ones tagged private) and case briefs. Your order is also searched on the web, so leave out personal details. It needs closed-app alerts set up, and takes about 5 to 10 minutes.</p>
      {message && <p role="status">{message}</p>}
      <section className="card"><h2>Missions</h2>{!missions.length && <p className="muted">No missions yet.</p>}
        <ul className="tasks">{missions.map((m) => <li key={m.id}><span>{m.goal}<small>{m.status === 'Ready' ? 'Ready' : m.status === 'Failed' ? `Stopped: ${m.error}` : m.status === 'Queued' ? 'Waiting to start (within a minute)' : `${STAGES[m.stage]} (${m.stage + 1} of 4)`}{m.status !== 'Failed' && m.error ? `. ${m.error}` : ''}</small></span>
          <span className="row">{m.status === 'Failed' && <button onClick={() => act(() => db.update('missions', m.id, { status: 'Working', attempts: 0, error: null, retry_after: null }))}>Try again</button>}
            {Object.keys(m.results ?? {}).length > 0 && <button onClick={() => setOpenId(m.id === openId ? '' : m.id)}>{m.id === openId ? 'Close' : 'Open'}</button>}
            <button onClick={() => confirm(`Delete “${m.goal}”?`) && act(() => db.remove('missions', m.id))}>Delete</button></span></li>)}</ul></section>
      {open && <>
        {open.results.gaps && <section className="card"><h2>What you need</h2><p className="pre">{linked(open.results.gaps)}</p></section>}
        {open.results.pack && <section className="card"><h2>Revision pack</h2><p className="pre">{open.results.pack}</p><button onClick={() => downloadWord(open.goal, `${open.results.pack}\n\n${open.results.gaps ?? ''}`)}>Download as Word</button></section>}
        {open.results.cards && <section className="card"><h2>{open.results.cards.length} flashcards</h2><button onClick={() => saveCards(open)}>Save to Revision Centre</button></section>}
        {open.results.mock && <section className="card"><h2>Mock exam</h2><ol>{open.results.mock.map((q: Row, i: number) => <li key={i}>{q.question} <small>({q.marks} marks)</small></li>)}</ol><button onClick={() => saveMock(open)}>Send to Exam Hall</button></section>}
        <p className="muted">AI-written: check points of law in a textbook or law report.</p>
      </>}
    </>
  );
}
