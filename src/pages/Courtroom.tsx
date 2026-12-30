import { useState, type FormEvent } from 'react';
import { db, supabase } from '../lib/data';
import type { Act } from '../lib/format';
import { major } from '../lib/major';
import type { Line } from '../lib/voice';
import type { Health } from '../App';
import Voice from './Voice';

type Result = { total: number; summary: string; scores: { name: string; score: number; comment: string }[] };

export default function Courtroom({ health, act, changed }: { health: Health; act: Act; changed: () => void }) {
  const [file, setFile] = useState('');
  const [title, setTitle] = useState('');
  const [side, setSide] = useState('claimant');
  const [inCourt, setInCourt] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  if (!supabase) return <section className="card"><p>The courtroom needs sign-in.</p></section>;

  async function make(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy('file'); setMessage('');
    try { const out = await major({ action: 'case-file', area: new FormData(e.currentTarget).get('area') }); setFile(out.file); setTitle(out.title); setLines([]); setResult(null); }
    catch (err) { setMessage((err as Error).message); }
    setBusy('');
  }
  async function score() {
    setBusy('score'); setMessage('');
    try {
      const out: Result = await major({ action: 'advocacy', transcript: lines, role: side });
      setResult(out);
      await act(() => db.insert('mastery_log', { topic: 'Advocacy', score: out.total, marks: 50, source: 'courtroom' }));
    } catch (err) { setMessage((err as Error).message); }
    setBusy('');
  }
  const save = async () => {
    const r = result!;
    const body = [`Practice score: ${r.total}/50`, r.summary, ...r.scores.map((s) => `${s.name} (${s.score}/10): ${s.comment}`)].join('\n\n');
    if (await act(() => db.insert('notes', { title: `Courtroom: ${title || 'Practice trial'}`.slice(0, 200), body: body.slice(0, 20000) }))) setMessage('Saved to Notes.');
  };

  if (inCourt) return <>
    <button onClick={() => setInCourt(false)}>Leave the courtroom</button>
    <details className="card"><summary>Case file</summary><p className="pre">{file}</p></details>
    <Voice health={health} changed={changed} practice={{ mode: 'trial', side, topic: file }} onEnd={(l) => { setLines((old) => [...old, ...l]); setInCourt(false); }} />
  </>;

  return (
    <>
      <form className="card row" onSubmit={make}>
        <input name="area" maxLength={120} placeholder="Area of law, e.g. negligence" aria-label="Area of law" />
        <button className="primary" disabled={!!busy}>{busy === 'file' ? 'Preparing the case…' : 'Give me a case'}</button></form>
      {message && <p role="status">{message}</p>}
      <section className="card editor"><h2 className="wide">{title || 'Case file'}</h2>
        <label className="wide">Use the generated case, or write your own<textarea rows={12} maxLength={4000} value={file} onChange={(e) => setFile(e.target.value)} /></label>
        <label>You appear for<select value={side} onChange={(e) => setSide(e.target.value)}><option value="claimant">Claimant</option><option value="defendant">Defendant</option><option value="prosecution">Prosecution</option></select></label>
        <div className="wide"><button className="primary" disabled={!file.trim()} onClick={() => { setLines([]); setResult(null); setInCourt(true); }}>Enter court</button></div>
      </section>
      <p className="muted">You speak with the judge, opposing counsel and witnesses. Say “objection” to object. Tap “End conversation” when finished, then ask for your score. Practice only; check any law it mentions.</p>
      {!!lines.length && !result && <button className="primary" disabled={!!busy} onClick={score}>{busy === 'score' ? 'Scoring…' : 'Score my advocacy'}</button>}
      {result && <section className="card"><h2>Practice score: {result.total}/50</h2><p className="pre">{result.summary}</p>
        {result.scores.map((s) => <div key={s.name}><h3>{s.name}: {s.score}/10</h3><p className="pre">{s.comment}</p></div>)}
        <button onClick={save}>Save as note</button></section>}
    </>
  );
}
