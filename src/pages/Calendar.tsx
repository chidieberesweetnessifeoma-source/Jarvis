import { useState } from 'react';
import { db, type Row } from '../lib/data';
import { clock, toAppleCalendar, when, type Act } from '../lib/format';
import { agendaFor } from '../lib/logic';
import Editor, { type Field } from '../components/Editor';

const FIELDS: Field[] = [
  { name: 'title', label: 'Event', required: true }, { name: 'starts_at', label: 'Starts', type: 'time', required: true },
  { name: 'ends_at', label: 'Ends', type: 'time' }, { name: 'location', label: 'Location' },
];
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const monday = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

export default function Calendar({ data, act }: { data: Record<string, Row[]>; act: Act }) {
  const [view, setView] = useState<'month' | 'week' | 'day'>('month');
  const [day, setDay] = useState(new Date());
  const [editing, setEditing] = useState<Row | null>(null);
  const { calendar_events: events = [], tasks = [], reminders = [] } = data;
  const school = { classes: data.timetable_events, assignments: data.assignments, exams: data.examinations };

  const first = view === 'month' ? monday(new Date(day.getFullYear(), day.getMonth(), 1)) : view === 'week' ? monday(day) : day;
  const days = Array.from({ length: view === 'month' ? 42 : view === 'week' ? 7 : 1 }, (_, i) => addDays(first, i));
  const move = (n: number) => setDay(view === 'month' ? new Date(day.getFullYear(), day.getMonth() + n, 1) : addDays(day, n * (view === 'week' ? 7 : 1)));
  const agenda = agendaFor(day, events, tasks, reminders, school);
  const save = (v: Record<string, any>) => (v.ends_at && v.ends_at < v.starts_at ? Promise.resolve('The end must be after the start.')
    : act(() => (editing ? db.update('calendar_events', editing.id, v) : db.insert('calendar_events', v))).then((ok) => { if (ok) setEditing(null); return ok; }));
  const noon = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12).toISOString();

  return (
    <>
      <div className="row actions">
        {(['month', 'week', 'day'] as const).map((v) => <button key={v} className={view === v ? 'primary' : ''} aria-pressed={view === v} onClick={() => setView(v)}>{v[0].toUpperCase() + v.slice(1)}</button>)}
        <button onClick={() => move(-1)} aria-label="Previous">‹</button><button onClick={() => setDay(new Date())}>Today</button><button onClick={() => move(1)} aria-label="Next">›</button>
        <b>{day.toLocaleDateString([], view === 'month' ? { month: 'long', year: 'numeric' } : { dateStyle: 'full' })}</b>
      </div>
      {view !== 'day' && <div className="card cal">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <small key={d}>{d}</small>)}
        {days.map((d) => { const n = agendaFor(d, events, tasks, reminders, school).length; const on = d.toDateString() === day.toDateString(); return (
          <button key={d.toISOString()} className={`${on ? 'primary' : ''} ${view === 'month' && d.getMonth() !== day.getMonth() ? 'dim' : ''}`} aria-pressed={on}
            aria-label={`${d.toLocaleDateString()}, ${n} items`} onClick={() => setDay(d)}><span>{d.getDate()}</span><small>{n ? `${n} •` : ' '}</small></button>); })}
      </div>}
      <section className="card"><h2>{day.toLocaleDateString([], { dateStyle: 'medium' })}</h2>
        {!agenda.length && <p className="muted">Nothing saved for this day.</p>}
        <ul className="tasks">{agenda.map((a) => <li key={a.row.id}>
          <span>{a.row.title}<small>{a.kind} · {clock(a.at)}{a.row.location && ` · ${a.row.location}`}</small></span>
          <span className="row">
            <button onClick={() => toAppleCalendar(a.row.title, a.at, a.row.ends_at, a.row.location)}>Add to Apple Calendar</button>
            {a.kind === 'Event' && <><button onClick={() => setEditing(a.row)}>Edit</button>
              <button onClick={() => confirm(`Delete “${a.row.title}”?`) && act(() => db.remove('calendar_events', a.row.id))}>Delete</button></>}
          </span></li>)}</ul>
      </section>
      <section className="card"><h2>{editing ? `Edit: ${editing.title} (${when(editing.starts_at)})` : 'New event'}</h2>
        <Editor key={editing?.id ?? day.toDateString()} fields={FIELDS} initial={editing ?? { starts_at: noon }} submit={editing ? 'Save changes' : 'Add event'} onSave={save} onCancel={editing ? () => setEditing(null) : undefined} /></section>
    </>
  );
}
