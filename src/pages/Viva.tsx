import { useEffect, useRef, useState } from 'react';
import { db, supabase, type Row } from '../lib/data';
import type { Act } from '../lib/format';
import { major } from '../lib/major';
import { mastery } from '../../shared/mastery';

const SECONDS = 60;
const say = (text: string) => { try { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(text)); } catch { /* read it instead */ } };

export default function Viva({ data, act }: { data: Record<string, Row[]>; act: Act }) {
  const [topic, setTopic] = useState('');
  const [asked, setAsked] = useState<{ question: string; topic: string } | null>(null);
  const [answer, setAnswer] = useState('');
  const [left, setLeft] = useState(SECONDS);
  const [result, setResult] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const latest = useRef(''); latest.current = answer;
  const sent = useRef(false);
  const topics = mastery({ cards: data.flashcards ?? [], exams: data.mock_exams ?? [], logs: data.mastery_log ?? [] }).filter((t) => t.topic !== 'Exam technique');

  async function submit() {
    if (sent.current || !asked) return;
    sent.current = true; setBusy(true); setMessage('');
    try {
      const out = await major({ action: 'exam-mark', questions: [{ question: `Oral question, answered in ${SECONDS} seconds (do not penalise brevity): ${asked.question}`, marks: 10 }], answers: [latest.current] });
      setResult(out.results[0]);
      await act(() => db.insert('mastery_log', { topic: asked.topic.slice(0, 120), score: out.results[0].score, marks: out.results[0].marks, source: 'viva' }));
    } catch (e) { setMessage((e as Error).message); sent.current = false; }
    setBusy(false);
  }
  useEffect(() => {
    if (!asked || result || busy || sent.current) return;
    if (left <= 0) { submit(); return; }
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [asked, left, result, busy]);
  useEffect(() => () => { try { speechSynthesis.cancel(); } catch { /* nothing playing */ } }, []);

  async function ask() {
    setBusy(true); setMessage(''); setResult(null); setAnswer(''); setAsked(null);
    // Mostly weak topics, with some variety.
    const pool = topics.slice(0, 5);
    const subject = topic.trim() || pool[Math.floor(Math.random() * pool.length)]?.topic || 'Nigerian legal system';
    try {
      const out = await major({ action: 'exam', topic: `${subject} (one short oral question answerable in a minute)`, count: 1 });
      sent.current = false; setLeft(SECONDS); setAsked({ question: out.questions[0].question, topic: subject }); say(out.questions[0].question);
    } catch (e) { setMessage((e as Error).message); }
    setBusy(false);
  }
  if (!supabase) return <section className="card"><p>The viva needs sign-in.</p></section>;
  return (
    <>
      <section className="card row">
        <input value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={120} placeholder="Topic (blank: your weak ones)" aria-label="Viva topic" />
        <button className="primary" disabled={busy} onClick={ask}>Ask me now</button>
      </section>
      {message && <p role="status">{message}</p>}
      {busy && !asked && <p>Thinking of a question…</p>}
      {asked && <section className="card voice"><p className="timer">{result ? `${result.score}/${result.marks}` : left}</p><p>{asked.question}</p>
        {!result && <><textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={5} maxLength={5000} placeholder="Answer here. Tap the microphone on your keyboard to speak it." aria-label="Your answer" />
          <button className="primary" disabled={busy} onClick={submit}>{busy ? 'Marking…' : 'Submit'}</button></>}
        {result && <p>{result.comment}</p>}</section>}
      <p className="muted">To get surprise alerts, set them under Settings, Alerts.</p>
    </>
  );
}
