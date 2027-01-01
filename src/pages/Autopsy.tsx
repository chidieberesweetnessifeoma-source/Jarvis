import { useState } from 'react';
import { db, missing, supabase, type Row } from '../lib/data';
import type { Act } from '../lib/format';
import { major } from '../lib/major';

export function evidenceFrom(data: Record<string, Row[]>) {
  return [
    ...(data.mock_exams ?? []).flatMap((x) => (x.results ?? []).filter((r: Row) => r.comment && r.comment !== 'Not answered.').map((r: Row) => `Mock exam, ${r.score}/${r.marks}: ${r.comment}`)),
    ...(data.firm_matters ?? []).flatMap((m) => (m.steps ?? []).filter((s: Row) => s.feedback).map((s: Row) => `Law firm ${s.title}, ${s.score}/10: ${s.feedback}`)),
  ];
}

function Drill({ question, act }: { question: string; act: Act }) {
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function mark() {
    setBusy(true); setMessage('');
    try {
      const out = await major({ action: 'exam-mark', questions: [{ question, marks: 20 }], answers: [answer] });
      setResult(out.results[0]);
      await act(() => db.insert('mastery_log', { topic: 'Exam technique', score: out.results[0].score, marks: out.results[0].marks, source: 'drill' }));
    } catch (e) { setMessage((e as Error).message); }
    setBusy(false);
  }
  return (
    <>
      <p><strong>Drill:</strong> {question}</p>
      <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={5} maxLength={20000} aria-label="Your drill answer" />
      <button disabled={busy || answer.trim().length < 20} onClick={mark}>{busy ? 'Marking…' : 'Mark my drill'}</button>
      {result && <p role="status">{result.score}/{result.marks}. {result.comment}</p>}
      {message && <p role="alert">{message}</p>}
    </>
  );
}

export default function Autopsy({ data, act }: { data: Record<string, Row[]>; act: Act }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const evidence = evidenceFrom(data);
  const latest = (data.saved_reports ?? []).filter((r) => r.kind === 'autopsy').sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!supabase) return <section className="card"><p>The autopsy needs sign-in.</p></section>;
  if (missing.has('saved_reports')) return <div className="banner bad" role="alert">One setup step is left: run <code>0011_anywhere.sql</code> in Supabase, then reload.</div>;
  async function run() {
    setBusy(true); setMessage('');
    try {
      const report = await major({ action: 'autopsy', evidence: evidence.slice(-60) });
      await act(() => db.insert('saved_reports', { kind: 'autopsy', title: 'Mistake autopsy', report }));
    } catch (e) { setMessage((e as Error).message); }
    setBusy(false);
  }
  return (
    <>
      <section className="card"><h2>How you lose marks</h2>
        <p className="muted">{evidence.length} marked answer{evidence.length === 1 ? '' : 's'} available from mock exams and law firm work. At least 3 are needed.</p>
        <button className="primary" disabled={busy || evidence.length < 3} onClick={run}>{busy ? 'Examining…' : latest ? 'Run it again' : 'Run the autopsy'}</button>
        {message && <p role="status">{message}</p>}
      </section>
      {latest && <>
        {!latest.report.habits.length && <section className="card"><p>No habit shows up twice yet. Get more answers marked.</p></section>}
        {latest.report.habits.map((h: Row) => <section className="card" key={`${latest.id}:${h.habit}`}><h2>{h.habit}</h2><p>{h.evidence}</p><p><strong>Fix:</strong> {h.fix}</p><Drill question={h.drill} act={act} /></section>)}
        {latest.report.strength && <section className="card"><h2>What you do well</h2><p>{latest.report.strength}</p></section>}
      </>}
    </>
  );
}
