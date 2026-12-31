import { useState, type FormEvent } from 'react';
import { db, missing, supabase, type Row } from '../lib/data';
import type { Act } from '../lib/format';
import { major } from '../lib/major';
import { mastery, readiness } from '../../shared/mastery';

type Turn = { role: 'user' | 'tutor'; text: string; score?: number | null };

export default function Mastery({ data, act }: { data: Record<string, Row[]>; act: Act }) {
  const list = mastery({ cards: data.flashcards, exams: data.mock_exams, logs: data.mastery_log });
  const [topic, setTopic] = useState('');
  // A topic picked on the Law Universe map arrives ready to start.
  const [picked] = useState(() => { try { const t = sessionStorage.getItem('jarvis:study-topic') ?? ''; sessionStorage.removeItem('jarvis:study-topic'); return t; } catch { return ''; } });
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (!supabase) return <section className="card"><p>The Mastery Engine needs sign-in.</p></section>;
  const ready = readiness(list);

  async function say(subject: string, history: Turn[]) {
    setBusy(true); setMessage('');
    try {
      const out = await major({ action: 'tutor', topic: subject, turns: history });
      setTurns([...history, { role: 'tutor', text: out.message, score: out.score }]); setText('');
      if (out.score !== null) await act(() => db.insert('mastery_log', { topic: subject.slice(0, 120), score: out.score, marks: 10, source: 'tutor' }));
    } catch (e) { setMessage((e as Error).message); }
    setBusy(false);
  }
  const start = (subject: string) => { setTopic(subject); setTurns([]); setText(''); say(subject, []); };
  const answer = (e: FormEvent) => { e.preventDefault(); if (text.trim() && !busy) say(topic, [...turns, { role: 'user', text: text.trim() }]); };

  if (topic) return (
    <>
      <div className="row actions"><button onClick={() => setTopic('')}>End lesson</button></div>
      <section className="card chat" aria-live="polite"><h2>{topic}</h2>
        {turns.map((t, i) => <p key={i} className={`bubble ${t.role === 'user' ? 'user' : 'assistant'}`}>{t.score !== null && t.score !== undefined ? `Your answer: ${t.score}/10\n\n` : ''}{t.text}</p>)}
        {busy && <p className="bubble muted">Thinking…</p>}
      </section>
      {message && <div className="banner bad" role="alert">{message} {!turns.length && <button onClick={() => say(topic, [])}>Try again</button>}</div>}
      <form className="card row" onSubmit={answer}><input value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} placeholder="Your answer" aria-label="Your answer" /><button className="primary" disabled={busy || !turns.length}>Send</button></form>
    </>
  );
  return (
    <>
      {missing.has('mastery_log') && <div className="banner bad" role="alert">One setup step is left: run <code>0008_advanced.sql</code> in Supabase, then reload.</div>}
      <section className="card voice"><p className="timer">{ready === null ? '–' : `${ready}%`}</p><p>Estimated readiness across {list.length} topic{list.length === 1 ? '' : 's'}</p>
        <p className="muted">Worked out from your flashcards, mock exams and lessons. Untested topics count as zero. It is a study guide, not a grade prediction.</p></section>
      <form className="card row" onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get('topic')).trim(); if (v) start(v); }}>
        <input name="topic" defaultValue={picked} required maxLength={120} placeholder="Learn any topic, e.g. Consideration" aria-label="Topic" /><button className="primary">Start lesson</button></form>
      <section className="card"><h2>Your topics, weakest first</h2>{!list.length && <p className="muted">Take a lesson, review flashcards or sit a mock exam to fill this map.</p>}
        <ul className="tasks">{list.map((t) => <li key={t.topic}>
          <span>{t.topic}<small>{t.level}{t.percent !== null && ` · ${t.percent}%`}</small></span>
          <button onClick={() => start(t.topic)}>Teach me</button>
          <progress className={t.level === 'Weak' ? 'over' : ''} max={100} value={t.percent ?? 0} aria-label={t.topic} /></li>)}</ul>
      </section>
    </>
  );
}
