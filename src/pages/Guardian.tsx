import { useState } from 'react';
import { db, supabase, type Row } from '../lib/data';
import type { Act } from '../lib/format';
import { catchUp, risks } from '../../shared/guardian';
import { mastery } from '../../shared/mastery';
import AlertSettings from '../components/AlertSettings';

export default function Guardian({ data, act }: { data: Record<string, Row[]>; act: Act }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const input = { tasks: data.tasks, assignments: data.assignments, exams: data.examinations, blocks: data.study_blocks, cards: data.flashcards, sessions: data.study_sessions,
    topics: mastery({ cards: data.flashcards, exams: data.mock_exams, logs: data.mastery_log }) };
  const found = risks(input);
  const moves = catchUp(input);
  const week = Date.now() - 7 * 864e5;
  const minutes = (data.study_sessions ?? []).filter((s) => +new Date(s.started_at) > week).reduce((n, s) => n + s.minutes, 0);
  const done = (data.tasks ?? []).filter((t) => t.completed_at && +new Date(t.completed_at) > week).length;
  const answers = (data.mastery_log ?? []).filter((l) => +new Date(l.created_at) > week).length;
  const mocks = (data.mock_exams ?? []).filter((x) => x.results && +new Date(x.submitted_at ?? x.created_at) > week).length;

  async function move() {
    if (!confirm(`Move ${moves.length} overdue item${moves.length === 1 ? '' : 's'} to the new dates shown?`)) return;
    setBusy(true); setMessage('');
    const ok = await act(async () => {
      for (const m of moves) {
        if (m.table === 'study_blocks') await db.update('study_blocks', m.id, { day: m.to });
        else {
          const old = new Date((data.tasks ?? []).find((t) => t.id === m.id)!.due_at);
          const next = new Date(`${m.to}T00:00:00`); next.setHours(old.getHours(), old.getMinutes());
          await db.update('tasks', m.id, { due_at: next.toISOString() });
        }
      }
    });
    setBusy(false);
    if (ok) setMessage('Your plan has been rearranged.');
  }

  return (
    <>
      <section className="card"><h2>Status</h2>
        {found.length ? <ul>{found.map((r) => <li key={r.text}><strong>{r.level === 'high' ? 'Urgent: ' : ''}</strong>{r.text}</li>)}</ul> : <p>You are on track. Nothing needs attention.</p>}</section>
      {message && <p role="status">{message}</p>}
      {!!moves.length && <section className="card"><h2>Catch-up plan</h2>
        <ul className="tasks">{moves.map((m) => <li key={m.id}><span>{m.title}<small>{m.from} → {m.to}</small></span></li>)}</ul>
        <button className="primary" disabled={busy} onClick={move}>{busy ? 'Moving…' : 'Apply catch-up plan'}</button>
        <p className="muted">Assignments and exam dates are never moved.</p></section>}
      <section className="card"><h2>Last 7 days</h2><ul>
        <li>Study time: {Math.floor(minutes / 60)} h {minutes % 60} min</li><li>Tasks finished: {done}</li><li>Tutor answers: {answers}</li><li>Mock exams marked: {mocks}</li></ul></section>
      {supabase && <AlertSettings />}
    </>
  );
}
