import { useState } from 'react';
import { db, type Row } from '../lib/data';
import type { Act } from '../lib/format';
import Editor, { type Field } from '../components/Editor';
import { localDate } from '../lib/logic';
import { longest, streak } from '../../shared/habits';
import { ask, daysLeft } from './Academic';

const FIELDS: Field[] = [
  { name: 'title', label: 'Goal', required: true },
  { name: 'horizon', label: 'Term', type: 'select', options: [['short', 'Short-term'], ['long', 'Long-term']] },
  { name: 'due_on', label: 'Deadline', type: 'date' },
];

export default function Goals({ data, act }: { data: Record<string, Row[]>; act: Act }) {
  const { personal_goals: goals = [], habits = [], habit_logs: logs = [] } = data;
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const today = localDate();
  const datesFor = (id: string) => logs.filter((l) => l.habit_id === id).map((l) => String(l.done_on));

  async function tick(h: Row) {
    setBusy(h.id); // a double tap must not add the same day twice
    const mine = logs.find((l) => l.habit_id === h.id && l.done_on === today);
    await act(() => (mine ? db.remove('habit_logs', mine.id) : db.insert('habit_logs', { habit_id: h.id, done_on: today })));
    setBusy('');
  }
  const setProgress = (g: Row, value: number) => act(() => db.update('personal_goals', g.id, { progress: Math.min(100, Math.max(0, value)) }));

  const best = Math.max(0, ...habits.filter((h) => h.frequency === 'daily').map((h) => longest(datesFor(h.id), 'daily')));
  const done = goals.filter((g) => g.progress === 100).length;
  const achievements = [
    ['First habit tick', logs.length >= 1], ['7-day streak', best >= 7], ['30-day streak', best >= 30], ['100 habit ticks', logs.length >= 100],
    ['First goal completed', done >= 1], ['5 goals completed', done >= 5],
  ] as const;

  return (
    <>
      <section className="card"><h2>New goal</h2><Editor fields={FIELDS} initial={{ horizon: 'short' }} submit="Save goal" onSave={(v) => act(() => db.insert('personal_goals', { ...v, progress: 0 }))} /></section>
      <div className="grid">
        {(['short', 'long'] as const).map((term) => <section className="card" key={term}><h2>{term === 'short' ? 'Short-term goals' : 'Long-term goals'}</h2>
          {!goals.some((g) => g.horizon === term) && <p className="muted">None yet.</p>}
          {goals.filter((g) => g.horizon === term).map((g) => editing === g.id
            ? <Editor key={g.id} fields={FIELDS} initial={g} submit="Save changes" onCancel={() => setEditing(null)} onSave={async (v) => { const ok = await act(() => db.update('personal_goals', g.id, v)); if (ok) setEditing(null); return ok; }} />
            : <div key={g.id} className="bar">
                <span>{g.progress === 100 ? '✓ ' : ''}{g.title} — {g.progress}%{g.due_on && g.progress < 100 && ` · ${daysLeft(`${g.due_on}T12:00`) < 0 ? 'overdue' : `${daysLeft(`${g.due_on}T12:00`)} days left`}`}</span>
                <progress max={100} value={g.progress} />
                <div className="row">
                  <button onClick={() => setProgress(g, g.progress - 10)} aria-label={`Less progress on ${g.title}`}>−10%</button>
                  <button onClick={() => setProgress(g, g.progress + 10)} aria-label={`More progress on ${g.title}`}>+10%</button>
                  <button onClick={() => ask(`Break my goal "${g.title}" into small achievable tasks. Show me the list first, and save them as tasks only after I agree.`)}>Break into tasks</button>
                  <button onClick={() => setEditing(g.id)}>Edit</button>
                  <button onClick={() => confirm(`Delete “${g.title}”?`) && act(() => db.remove('personal_goals', g.id))}>Delete</button>
                </div>
              </div>)}
        </section>)}
      </div>
      <section className="card"><h2>New habit</h2><Editor submit="Save habit" initial={{ frequency: 'daily' }}
        fields={[{ name: 'title', label: 'Habit', required: true }, { name: 'frequency', label: 'How often', type: 'select', options: [['daily', 'Daily'], ['weekly', 'Weekly']] }]}
        onSave={(v) => act(() => db.insert('habits', v))} /></section>
      <section className="card"><h2>Habits</h2>{!habits.length && <p className="muted">No habits yet.</p>}
        <ul className="tasks">{habits.map((h) => {
          const s = streak(datesFor(h.id), h.frequency, today), unit = h.frequency === 'weekly' ? 'week' : 'day';
          const tickedToday = datesFor(h.id).includes(today);
          return <li key={h.id}><span>{h.title}<small>{h.frequency} · streak {s.current} {unit}{s.current === 1 ? '' : 's'} · best {longest(datesFor(h.id), h.frequency)}</small></span>
            <span className="row">
              {s.doneNow && !tickedToday ? <span>Done this week</span> : <button className={tickedToday ? '' : 'primary'} disabled={busy === h.id} onClick={() => tick(h)}>{tickedToday ? 'Undo today' : 'Done today'}</button>}
              <button onClick={() => confirm(`Delete “${h.title}” and its history?`) && act(() => db.remove('habits', h.id))}>Delete</button>
            </span></li>;
        })}</ul></section>
      <section className="card"><h2>Achievements</h2><ul>{achievements.map(([label, earned]) => <li key={label} className={earned ? '' : 'muted'}>{earned ? '🏆' : '○'} {label}</li>)}</ul></section>
    </>
  );
}
