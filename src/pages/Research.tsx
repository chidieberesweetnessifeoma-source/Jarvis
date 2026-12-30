import { useState, type FormEvent } from 'react';
import { db, supabase } from '../lib/data';
import type { Act } from '../lib/format';
import { downloadWord, major } from '../lib/major';
import { linked } from '../components/linked';
import type { Health } from '../App';

export default function Research({ health, act }: { health: Health; act: Act }) {
  const [memo, setMemo] = useState<{ question: string; text: string } | null>(() => { try { return JSON.parse(localStorage.getItem('jarvis:memo') || 'null'); } catch { return null; } });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (!supabase) return <section className="card"><p>The Research Desk needs sign-in.</p></section>;
  const noKey = typeof health === 'object' && !health.searchKey;

  async function research(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const question = String(new FormData(e.currentTarget).get('q')).trim();
    if (!question) return;
    setBusy(true); setMessage('');
    try {
      const next = { question, text: (await major({ action: 'memo', question })).memo };
      setMemo(next);
      try { localStorage.setItem('jarvis:memo', JSON.stringify(next)); } catch { /* save it as a note */ }
    } catch (err) { setMessage((err as Error).message); }
    setBusy(false);
  }
  const save = async () => { if (await act(() => db.insert('notes', { title: `Research: ${memo!.question}`.slice(0, 200), body: memo!.text.slice(0, 20000) }))) setMessage('Saved to Notes.'); };

  return (
    <>
      {noKey && <div className="banner bad" role="alert">Web search is not switched on yet. Add <code>TAVILY_API_KEY</code> in Vercel, then redeploy.</div>}
      <form className="card editor" onSubmit={research}>
        <label className="wide">Your legal question<textarea name="q" rows={3} required maxLength={1500} placeholder="e.g. When can a Nigerian company director be personally liable for the company's debts?" /></label>
        <div className="wide"><button className="primary" disabled={busy || noKey}>{busy ? 'Researching. This can take a minute…' : 'Research this'}</button></div>
      </form>
      <p className="muted">Uses about 3 of your free monthly searches each time, and public web pages only, not paid law reports. Check every authority in the original before relying on it. Questions go to Tavily and Gemini.</p>
      {message && <p role="status">{message}</p>}
      {memo && <section className="card"><h2>{memo.question}</h2><p className="pre">{linked(memo.text)}</p>
        <button onClick={save}>Save as note</button><button onClick={() => downloadWord(memo.question, memo.text)}>Export to Word</button></section>}
    </>
  );
}
