import { useState } from 'react';
import { db, type Row } from '../lib/data';
import { clock, toAppleCalendar, when, type Act } from '../lib/format';
import { agendaFor, briefing, groupTasks, review } from '../lib/logic';
import Editor from '../components/Editor';
import { TaskList } from './Tasks';

export default function Daily({ data, act }: { data: Record<string, Row[]>; act: Act }) {
  const [report, setReport] = useState('');
  const { calendar_events: events = [], tasks = [], reminders = [] } = data;
  const school = { classes: data.timetable_events, assignments: data.assignments, exams: data.examinations };
  const now = new Date(), g = groupTasks(tasks, now);
  const priorities = [...g.overdue, ...g.today, ...g.upcoming].sort((a, b) => a.priority - b.priority || String(a.due_at ?? '9').localeCompare(String(b.due_at ?? '9'))).slice(0, 3);
  const week = Array.from({ length: 7 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i));
  const open = reminders.filter((r) => !r.done).sort((a, b) => a.remind_at.localeCompare(b.remind_at));
  const today = agendaFor(now, events, tasks, reminders, school);
  return (
    <>
      <div className="row actions">
        <button onClick={() => setReport(briefing(tasks, events, new Date()))}>Daily briefing</button>
        <button onClick={() => setReport(review(tasks, new Date()))}>End-of-day review</button>
      </div>
      {report && <section className="card" role="status"><p>{report}</p></section>}
      <div className="grid">
        <section className="card"><h2>Today's agenda</h2>{today.length ? <ul>{today.map((a) => <li key={a.row.id}>{clock(a.at)} — {a.row.title} <small>{a.kind}</small></li>)}</ul> : <p className="muted">Nothing timed for today.</p>}</section>
        <section className="card"><h2>Top priorities</h2><TaskList tasks={priorities} act={act} empty="No open tasks." /></section>
        <section className="card"><h2>Next seven days</h2><ul>{week.map((d) => { const items = agendaFor(d, events, tasks, reminders, school); return <li key={d.toISOString()}>{d.toLocaleDateString([], { weekday: 'short', day: 'numeric' })}: {items.length ? items.map((a) => a.row.title).join(', ') : <span className="muted">free</span>}</li>; })}</ul></section>
        <section className="card"><h2>Routines</h2><TaskList tasks={tasks.filter((t) => !t.completed_at && t.recurrence)} act={act} empty="Add a task with Repeat set to make a routine." /></section>
      </div>
      <section className="card"><h2>Reminders</h2>
        <p className="muted">Reminders pop up only while JARVIS is open. For an alert when it is closed, use “Add to Apple Calendar”.</p>
        {!open.length && <p className="muted">No reminders waiting.</p>}
        <ul className="tasks">{open.map((r) => <li key={r.id}><span>{r.title}<small>{when(r.remind_at)}</small></span><span className="row">
          <button onClick={() => toAppleCalendar(r.title, r.remind_at)}>Add to Apple Calendar</button>
          <button onClick={() => act(() => db.update('reminders', r.id, { done: true }))}>Done</button>
          <button onClick={() => confirm('Delete this reminder?') && act(() => db.remove('reminders', r.id))}>Delete</button></span></li>)}</ul>
        <Editor submit="Add reminder" fields={[{ name: 'title', label: 'Remind me to', required: true }, { name: 'remind_at', label: 'When', type: 'time', required: true }]}
          onSave={(v) => act(() => db.insert('reminders', { ...v, done: false }))} />
      </section>
    </>
  );
}
