import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { db, type Row } from '../lib/data';
import { groupTasks } from '../lib/logic';
import { toggleTask, when, type Act } from '../lib/format';
import Editor, { type Field } from '../components/Editor';

const CATEGORIES = ['Academic', 'Personal', 'Work', 'Projects', 'Finance', 'Other'];
const PRIORITY: [string, string][] = [['2', 'Normal'], ['1', 'High'], ['3', 'Low']];
export const TASK_FIELDS: Field[] = [
  { name: 'title', label: 'Task', required: true },
  { name: 'category', label: 'Category', type: 'select', options: CATEGORIES.map((c) => [c, c]) },
  { name: 'priority', label: 'Priority', type: 'select', options: PRIORITY },
  { name: 'due_at', label: 'Deadline', type: 'time' },
  { name: 'remind_at', label: 'Remind me', type: 'time' },
  { name: 'recurrence', label: 'Repeat', type: 'select', options: [['', 'Never'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']] },
];

export function TaskList({ tasks, act, empty }: { tasks: Row[]; act: Act; empty: string }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  if (!tasks.length) return <p className="muted">{empty}</p>;
  return <ul className="tasks">{tasks.map((t) => editing === t.id ? (
    <li key={t.id}><Editor fields={TASK_FIELDS} initial={{ ...t, priority: String(t.priority ?? 2), recurrence: t.recurrence ?? '' }} submit="Save changes" onCancel={() => setEditing(null)}
      onSave={async (v) => { const ok = await act(() => db.update('tasks', t.id, { ...v, priority: Number(v.priority) })); if (ok) setEditing(null); return ok; }} /></li>
  ) : (
    <li key={t.id}>
      <label><input type="checkbox" checked={!!t.completed_at} disabled={pending === t.id} onChange={async () => { setPending(t.id); await act(() => toggleTask(t)); setPending(null); }} />
        <span>{t.title}<small>{t.category ?? 'Personal'}{t.priority === 1 && ' · High priority'}{t.due_at && ` · due ${when(t.due_at)}`}{t.recurrence && ` · repeats ${t.recurrence}`}</small></span></label>
      <span className="row nowrap">
        <button aria-label={`Edit ${t.title}`} onClick={() => setEditing(t.id)}><Pencil size={16} /></button>
        <button aria-label={`Delete ${t.title}`} onClick={() => confirm(`Delete “${t.title}”?`) && act(() => db.remove('tasks', t.id))}><Trash2 size={16} /></button>
      </span>
    </li>))}</ul>;
}

export default function Tasks({ tasks, act }: { tasks: Row[]; act: Act }) {
  const [view, setView] = useState<'all' | 'today' | 'upcoming' | 'overdue' | 'completed'>('all');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [priority, setPriority] = useState('');
  const g = groupTasks(tasks);
  const shown = (view === 'all' ? [...g.overdue, ...g.today, ...g.upcoming] : g[view])
    .filter((t) => `${t.title} ${t.notes ?? ''}`.toLowerCase().includes(query.toLowerCase()) && (!category || t.category === category) && (!priority || String(t.priority) === priority));
  return (
    <>
      <section className="card"><h2>New task</h2>
        <Editor fields={TASK_FIELDS} submit="Add task" onSave={(v) => act(() => db.insert('tasks', { ...v, priority: Number(v.priority) }))} /></section>
      <div className="row actions">
        {(['all', 'today', 'upcoming', 'overdue', 'completed'] as const).map((v) => <button key={v} className={view === v ? 'primary' : ''} aria-pressed={view === v} onClick={() => setView(v)}>{v === 'all' ? 'All open' : v[0].toUpperCase() + v.slice(1)}</button>)}
      </div>
      <div className="row actions">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tasks" aria-label="Search tasks" />
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category"><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
        <select value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Filter by priority"><option value="">All priorities</option>{PRIORITY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </div>
      <section className="card"><TaskList tasks={shown} act={act} empty="No tasks match." /></section>
    </>
  );
}
