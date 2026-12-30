import { useState, type FormEvent } from 'react';
import { db, supabase } from '../lib/data';
import type { Act } from '../lib/format';
import { major } from '../lib/major';
import { linked } from '../components/linked';

export default function Brain({ act }: { act: Act }) {
  const [answer, setAnswer] = useState<{ question: string; text: string } | null>(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  if (!supabase) return <section className="card"><p>Second Brain needs sign-in.</p></section>;

  async function ask(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const question = String(new FormData(e.currentTarget).get('q')).trim();
    if (!question) return;
    setBusy('ask'); setMessage(''); setAnswer(null);
    try { setAnswer({ question, text: (await major({ action: 'brain', question })).answer }); }
    catch (err) { setMessage((err as Error).message); }
    setBusy('');
  }
  async function index() {
    setBusy('index'); setMessage('Reading your files. Keep this screen open…');
    const problems: string[] = [], skip: string[] = [];
    try {
      let count = 0;
      for (;;) {
        const r = await major({ action: 'index', skip });
        if (r.skipped) skip.push(r.skipped);
        else if (r.file) count++;
        if (r.problem) problems.push(`${r.file}: ${r.problem}`);
        if (!r.remaining) break;
        setMessage(`Read ${r.file}. ${r.remaining} to go…`);
      }
      setMessage([count ? `${count} file${count === 1 ? '' : 's'} read.` : problems.length ? '' : 'All your files are already searchable.', ...problems].join(' '));
    } catch (err) { setMessage(`${(err as Error).message} Press the button again later to carry on.`); }
    setBusy('');
  }
  const save = async () => { if (await act(() => db.insert('notes', { title: `Answer: ${answer!.question}`.slice(0, 200), body: answer!.text.slice(0, 20000) }))) setMessage('Saved to Notes.'); };

  return (
    <>
      <p className="muted">Searches your notes, case briefs, flashcards and files. Notes tagged “private” are left out. Matching passages go to Gemini's free tier, which may use and review them.</p>
      <form className="card row" onSubmit={ask}>
        <input name="q" required maxLength={1000} placeholder="Ask your own material, e.g. What makes an offer?" aria-label="Question" />
        <button className="primary" disabled={!!busy}>{busy === 'ask' ? 'Searching…' : 'Ask'}</button>
      </form>
      <div className="row actions"><button onClick={index} disabled={!!busy}>{busy === 'index' ? 'Reading files…' : 'Make new files searchable'}</button></div>
      <p className="muted">Notes, cases and cards are searched straight away. Files need that button once after you upload them.</p>
      {message && <p role="status">{message}</p>}
      {answer && <section className="card"><h2>{answer.question}</h2><p className="pre">{linked(answer.text)}</p><button onClick={save}>Save as note</button><button onClick={() => setAnswer(null)}>Close</button></section>}
    </>
  );
}
