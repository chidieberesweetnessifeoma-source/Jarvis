import { useEffect, useState, type FormEvent } from 'react';
import { db, supabase, type Row } from '../lib/data';

export default function Memory({ userId }: { userId?: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [enabled, setEnabled] = useState(true);
  const [query, setQuery] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  const run = async (f: () => Promise<unknown>) => {
    try { await f(); setRows(await db.list('saved_memories')); setError(''); return true; }
    catch (e) { setError((e as Error).message); return false; }
  };
  useEffect(() => {
    run(async () => {
      if (!supabase) return;
      const { data, error } = await supabase.from('preferences').select('memory_enabled').maybeSingle();
      if (error) throw new Error(error.message);
      if (data) setEnabled(data.memory_enabled);
    });
  }, []);

  const toggle = () => run(async () => {
    const { error } = await supabase!.from('preferences').upsert({ user_id: userId, memory_enabled: !enabled });
    if (error) throw new Error(error.message);
    setEnabled(!enabled);
  });
  async function add(e: FormEvent) {
    e.preventDefault();
    if (text.trim() && await run(() => db.insert('saved_memories', { content: text.trim() }))) setText('');
  }
  const edit = (r: Row) => {
    const content = prompt('Edit memory', r.content)?.trim();
    if (content) run(() => db.update('saved_memories', r.id, { content: content.slice(0, 500) }));
  };
  const shown = rows.filter((r) => r.content.toLowerCase().includes(query.toLowerCase()));

  return (
    <>
      {error && <div className="banner bad" role="alert">{error}</div>}
      {supabase && <section className="card"><label className="row"><input type="checkbox" checked={enabled} onChange={toggle} />Let JARVIS use and save memories</label></section>}
      <form className="card row" onSubmit={add}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Something to remember, e.g. I study best in the morning" aria-label="New memory" />
        <button className="primary">Save</button>
      </form>
      <section className="card">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search memories" aria-label="Search memories" />
        {!shown.length && <p className="muted">No memories to show.</p>}
        <ul className="tasks">{shown.map((r) => <li key={r.id}><span>{r.content}</span><span className="row">
          <button onClick={() => edit(r)}>Edit</button>
          <button onClick={() => confirm('Delete this memory?') && run(() => db.remove('saved_memories', r.id))}>Delete</button></span></li>)}</ul>
      </section>
    </>
  );
}
