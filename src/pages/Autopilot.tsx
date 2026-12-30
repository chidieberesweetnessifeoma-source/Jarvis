import { useState, type FormEvent } from 'react';
import { db, supabase, type Row } from '../lib/data';
import type { Act } from '../lib/format';
import { major } from '../lib/major';
import { generate } from '../lib/assist';
import { localDate } from '../lib/logic';
import { mastery } from '../../shared/mastery';

type Step = { type: 'task' | 'reminder' | 'flashcards' | 'mock'; date: string; title: string; topic: string; detail: string; on: boolean; done?: boolean };
const NAMES = { task: 'Study session', reminder: 'Reminder', flashcards: 'Flashcard deck', mock: 'Mock exam' };

export default function Autopilot({ data, act }: { data: Record<string, Row[]>; act: Act }) {
  const [plan, setPlan] = useState<{ summary: string; steps: Step[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (!supabase) return <section className="card"><p>Autopilot needs sign-in.</p></section>;
  const today = localDate();

  async function make(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setMessage(''); setPlan(null);
    try {
      const weak = mastery({ cards: data.flashcards, exams: data.mock_exams, logs: data.mastery_log }).filter((t) => (t.percent ?? 0) < 75).map((t) => t.topic);
      const exams = (data.examinations ?? []).filter((x) => x.starts_at && localDate(new Date(x.starts_at)) >= today).map((x) => `${x.title} on ${localDate(new Date(x.starts_at))}`);
      const out = await major({ action: 'autopilot', goal: f.get('goal'), deadline: f.get('deadline'), hours: Number(f.get('hours')), today, weak, exams });
      setPlan({ summary: out.summary, steps: out.steps.map((s: Step) => ({ ...s, on: true })) });
    } catch (err) { setMessage((err as Error).message); }
    setBusy(false);
  }

  /** Carries out the ticked steps one by one; a failure stops and can be resumed without repeating anything. */
  async function run() {
    const steps = plan!.steps.map((s) => ({ ...s }));
    setBusy(true);
    let failed = '';
    const todo = steps.filter((s) => s.on && !s.done);
    for (const [i, s] of todo.entries()) {
      setMessage(`Working on ${i + 1} of ${todo.length}: ${s.title}. Keep this screen open.`);
      try {
        const at = new Date(`${s.date}T18:00:00`).toISOString();
        if (s.type === 'task') await db.insert('tasks', { title: s.title, notes: s.detail || null, category: 'Academic', priority: 2, due_at: at });
        else if (s.type === 'reminder') await db.insert('reminders', { title: s.title, remind_at: at, done: false });
        else if (s.type === 'flashcards') {
          const { cards } = await generate({ kind: 'flashcards', topic: s.topic, count: 10 });
          for (const c of cards) await db.insert('flashcards', { deck: s.topic.slice(0, 80), front: c.front, back: c.back, box: 1, due_on: s.date });
        } else {
          const { questions } = await major({ action: 'exam', topic: s.topic, count: 3 });
          await db.insert('mock_exams', { title: s.title, minutes: 60, questions, answers: [] });
        }
        s.done = true; setPlan({ summary: plan!.summary, steps: [...steps] });
      } catch (e) { failed = `Stopped at “${s.title}”: ${(e as Error).message} Press the button again to carry on.`; break; }
    }
    await act(async () => {});
    setMessage(failed || `Done. ${todo.length} steps are now in your tasks, reminders, Revision Centre and Exam Hall.`);
    setBusy(false);
  }
  const toggle = (i: number) => setPlan({ ...plan!, steps: plan!.steps.map((s, j) => (j === i ? { ...s, on: !s.on } : s)) });
  const left = plan?.steps.filter((s) => s.on && !s.done).length ?? 0;

  return (
    <>
      <form className="card editor" onSubmit={make}>
        <label className="wide">Your goal<input name="goal" required maxLength={600} placeholder="e.g. Be ready for my Contract exam" /></label>
        <label>Finish by<input name="deadline" type="date" min={today} required /></label>
        <label>Study hours a week<input name="hours" type="number" min={1} max={80} defaultValue={10} required /></label>
        <div className="wide"><button className="primary" disabled={busy}>{busy && !plan ? 'Planning…' : 'Plan it for me'}</button></div>
      </form>
      {message && <p role="status">{message}</p>}
      {plan && <section className="card"><h2>Your plan. Nothing is saved until you approve.</h2><p className="pre">{plan.summary}</p>
        <ul className="tasks">{plan.steps.map((s, i) => <li key={i}>
          <label className="row"><input type="checkbox" checked={s.on} disabled={busy || s.done} onChange={() => toggle(i)} aria-label={s.title} />
            <span>{s.title}<small>{s.date} · {NAMES[s.type]}{s.detail && ` · ${s.detail}`}{s.done && ' · Added'}</small></span></label></li>)}</ul>
        <button className="primary" disabled={busy || !left} onClick={run}>Approve and add {left} steps</button><button disabled={busy} onClick={() => setPlan(null)}>Discard</button></section>}
    </>
  );
}
