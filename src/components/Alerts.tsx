import { useEffect, useState } from 'react';
import { db, type Row } from '../lib/data';
import { when, type Act } from '../lib/format';

/** Shows reminders that have come due. Works only while the app is open. */
export default function Alerts({ data, act }: { data: Record<string, Row[]>; act: Act }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 20_000); return () => clearInterval(t); }, []);
  const now = new Date().toISOString();
  const passed = (s?: string) => !!s && new Date(s).toISOString() <= now;
  const due = [
    ...(data.reminders ?? []).filter((r) => !r.done && passed(r.remind_at)).map((r) => ({ row: r, at: r.remind_at, dismiss: () => db.update('reminders', r.id, { done: true }) })),
    ...(data.tasks ?? []).filter((t) => !t.completed_at && passed(t.remind_at)).map((t) => ({ row: t, at: t.remind_at, dismiss: () => db.update('tasks', t.id, { remind_at: null }) })),
  ];
  return <>{due.map((d) => <div className="banner" role="alert" key={d.row.id}>⏰ {d.row.title} <small>{when(d.at)}</small> <button onClick={() => act(d.dismiss)}>Dismiss</button></div>)}</>;
}
