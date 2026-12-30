import { useEffect, useRef, useState, type FormEvent } from 'react';
import { db, missing, supabase, type Row } from '../lib/data';
import { when, type Act } from '../lib/format';
import { downloadWord, major } from '../lib/major';
import { record } from '../lib/recorder';
import { localDate } from '../lib/logic';

export default function Lectures({ data, act }: { data: Record<string, Row[]>; act: Act }) {
  const lectures = data.lectures ?? [];
  const [openId, setOpenId] = useState('');
  const [recording, setRecording] = useState(false);
  const [starting, setStarting] = useState(false);
  const [waiting, setWaiting] = useState(0);
  const [live, setLive] = useState('');
  const [message, setMessage] = useState('');
  const stop = useRef<(() => void) | null>(null);
  const queue = useRef<string[]>([]);
  const current = useRef({ id: '', text: '' });
  const working = useRef(false);
  const lock = useRef<any>(null);

  /** Turns waiting pieces into text, in order. A piece is only dropped once its words are saved. */
  async function work() {
    if (working.current) return;
    working.current = true;
    try {
      while (queue.current.length) {
        const { text } = await major({ action: 'transcribe', audio: queue.current[0] });
        const next = [current.current.text, text].filter(Boolean).join('\n').slice(0, 200000);
        await db.update('lectures', current.current.id, { transcript: next });
        current.current.text = next; queue.current.shift();
        setLive(next); setWaiting(queue.current.length); setMessage('');
      }
      if (!stop.current) await act(async () => {});
    } catch (e) { setMessage(`${(e as Error).message} The audio is kept while this page is open. Press Retry.`); }
    working.current = false;
  }
  function end(reason = '') {
    if (!stop.current) return;
    stop.current(); stop.current = null;
    lock.current?.release().catch(() => {});
    setRecording(false); if (reason) setMessage(reason);
    work();
  }
  useEffect(() => {
    const hidden = () => { if (document.hidden) end('Recording stopped because JARVIS left the screen.'); };
    document.addEventListener('visibilitychange', hidden);
    return () => { document.removeEventListener('visibilitychange', hidden); end(); };
  }, []);

  async function start(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (queue.current.length) return setMessage('Some audio from the last recording is not written yet. Press Retry first.');
    const title = String(new FormData(e.currentTarget).get('title')).trim() || `Lecture, ${new Date().toLocaleDateString()}`;
    setStarting(true); setMessage(''); setLive('');
    try {
      const halt = await record((wav) => { queue.current.push(wav); setWaiting(queue.current.length); work(); });
      const id = crypto.randomUUID();
      try { await db.insert('lectures', { id, title, transcript: '', notes: '' }); }
      catch (err) { halt(); throw err; }
      current.current = { id, text: '' };
      stop.current = halt; setRecording(true);
      lock.current = await (navigator as any).wakeLock?.request('screen').catch(() => null);
    } catch (err) { setMessage((err as Error).message); }
    setStarting(false);
  }

  if (!supabase) return <section className="card"><p>Lectures need sign-in.</p></section>;
  const open = lectures.find((l) => l.id === openId);
  if (open && !recording) return <Lecture key={open.id} lecture={open} act={act} back={() => setOpenId('')} />;
  return (
    <>
      {missing.has('lectures') && <div className="banner bad" role="alert">One setup step is left: run <code>0008_advanced.sql</code> in Supabase, then reload.</div>}
      {recording ? <section className="card voice"><div className="core listening" aria-hidden /><p role="status">Recording. Keep JARVIS open on screen.</p>
        <button className="danger" onClick={() => end()}>Stop recording</button></section>
        : <form className="card editor" onSubmit={start}>
          <label className="wide">Lecture title<input name="title" maxLength={200} placeholder="e.g. Contract law: consideration" /></label>
          <label className="row wide"><input type="checkbox" required />My lecturer and school allow me to record this class</label>
          <div className="wide"><button className="primary" disabled={starting}>{starting ? 'Starting…' : 'Start recording'}</button></div>
        </form>}
      <p className="muted">Words appear about a minute behind. Audio is not stored; it goes to Gemini's free tier, which may use and review it. A long lecture uses many of your daily free requests.</p>
      {message && <div className="banner bad" role="alert">{message} {!!waiting && <button onClick={work}>Retry</button>}</div>}
      {(recording || !!waiting) && <section className="card"><h2>Transcript</h2><p className="pre">{live || 'Listening…'}</p>{!!waiting && <p className="muted">{waiting} minute{waiting === 1 ? '' : 's'} of audio being written…</p>}</section>}
      {!recording && <section className="card"><h2>Your lectures</h2>{!lectures.length && <p className="muted">No lectures yet.</p>}
        <ul className="tasks">{lectures.map((l) => <li key={l.id}><span>{l.title}<small>{when(l.created_at)}{l.notes && ' · Notes ready'}</small></span>
          <span className="row"><button onClick={() => setOpenId(l.id)}>Open</button><button onClick={() => confirm(`Delete “${l.title}”?`) && act(() => db.remove('lectures', l.id))}>Delete</button></span></li>)}</ul></section>}
    </>
  );
}

function Lecture({ lecture, act, back }: { lecture: Row; act: Act; back: () => void }) {
  const [cards, setCards] = useState<{ front: string; back: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function notes() {
    setBusy(true); setMessage('');
    try {
      const out = await major({ action: 'lecture-notes', transcript: lecture.transcript });
      await act(() => db.update('lectures', lecture.id, { notes: out.notes }));
      setCards(out.cards);
    } catch (e) { setMessage((e as Error).message); }
    setBusy(false);
  }
  async function keep() {
    let saved = 0;
    setBusy(true);
    const ok = await act(async () => { for (const c of cards) { await db.insert('flashcards', { deck: lecture.title.slice(0, 80), ...c, box: 1, due_on: localDate() }); saved++; } });
    setCards(cards.slice(saved)); setBusy(false);
    if (ok) setMessage(`${saved} flashcards saved.`);
  }
  return (
    <>
      <div className="row actions"><button onClick={back}>All lectures</button><button className="primary" disabled={busy || !lecture.transcript} onClick={notes}>{busy ? 'Working…' : lecture.notes ? 'Rewrite notes and cards' : 'Make notes and cards'}</button></div>
      {message && <p role="status">{message}</p>}
      {!!cards.length && <section className="card"><h2>Check these cards</h2><ul className="tasks">{cards.map((c, i) => <li key={i}><span>{c.front}<small>{c.back}</small></span><button onClick={() => setCards(cards.filter((_, j) => j !== i))}>Remove</button></li>)}</ul>
        <button className="primary" disabled={busy} onClick={keep}>Save {cards.length} flashcards</button></section>}
      {lecture.notes && <section className="card"><h2>Notes: {lecture.title}</h2><p className="pre">{lecture.notes}</p>
        <button onClick={() => downloadWord(lecture.title, `# ${lecture.title}\n\n${lecture.notes}`)}>Export to Word</button></section>}
      <section className="card"><h2>Transcript</h2><p className="pre">{lecture.transcript || 'Nothing was transcribed.'}</p></section>
    </>
  );
}
