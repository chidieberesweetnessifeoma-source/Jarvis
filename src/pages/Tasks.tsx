import { useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { db, type Row } from '../lib/data';
import { groupTasks } from '../lib/logic';

type Act = (f: () => Promise<unknown>) => Promise<boolean>;

export function TaskList({ tasks, act, empty }: { tasks: Row[]; act: Act; empty: string }) {
  if (!tasks.length) return <p className="muted">{empty}</p>;
  return <ul className="tasks">{tasks.map((t) => (
    <li key={t.id}>
      <label><input type="checkbox" checked={!!t.completed_at}
        onChange={() => act(() => db.update('tasks', t.id, { completed_at: t.completed_at ? null : new Date().toISOString() }))} />
        <span>{t.title}<small>{t.category ?? 'Personal'}{t.due_at && ` · due ${new Date(t.due_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`}</small></span></label>
      <button aria-label={`Delete ${t.title}`} onClick={() => confirm(`Delete “${t.title}”?`) && act(() => db.remove('tasks', t.id))}><Trash2 size={16} /></button>
    </li>))}</ul>;
}

export default function Tasks({ tasks, act }: { tasks: Row[]; act: Act }) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Academic');
  const [due, setDue] = useState('');
  const [saving, setSaving] = useState(false);
  const g = groupTasks(tasks);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    if (await act(() => db.insert('tasks', { title: title.trim(), category, priority: 2, due_at: due ? new Date(due).toISOString() : null }))) { setTitle(''); setDue(''); }
    setSaving(false);
  }

  return (
    <>
      <p className="muted">Basic tasks for now. Editing, search, filters, priorities, reminders and repeats arrive in Phase 4.</p>
      <form className="card row" onSubmit={add}>
        <input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New task" aria-label="Task title" />
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
          {['Academic', 'Personal', 'Work', 'Projects', 'Finance', 'Other'].map((c) => <option key={c}>{c}</option>)}
        </select>
        <input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Deadline (optional)" />
        <button className="primary" disabled={saving}>{saving ? 'Saving…' : 'Add task'}</button>
      </form>
      <div className="grid">
        {([['Overdue', g.overdue], ['Today', g.today], ['Upcoming and undated', g.upcoming], ['Completed', g.completed]] as const).map(([name, rows]) =>
          <section className="card" key={name}><h2>{name}</h2><TaskList tasks={rows} act={act} empty="Nothing here." /></section>)}
      </div>
    </>
  );
}
