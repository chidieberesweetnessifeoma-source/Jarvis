import { useEffect, useRef, useState, type FormEvent } from 'react';
import { db, type Row } from '../lib/data';
import { when, type Act } from '../lib/format';
import { clockText, remaining, studied, type Timer } from '../lib/timer';
import { useSettings } from '../lib/settings';

const KEY = 'jarvis:timer';
const load = (): Timer | null => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };

export default function Study({ courses, sessions, act }: { courses: Row[]; sessions: Row[]; act: Act }) {
  const [timer, setTimerState] = useState<Timer | null>(load);
  const [, tick] = useState(0);
  const [minutes, setMinutes] = useState(25);
  const [goal, setGoal] = useState('');
  const [course, setCourse] = useState('');
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState('');
  const audio = useRef<AudioContext | null>(null);
  const finishing = useRef(false);
  const { settings, save, error } = useSettings();

  const setTimer = (t: Timer | null) => { setTimerState(t); try { t ? localStorage.setItem(KEY, JSON.stringify(t)) : localStorage.removeItem(KEY); } catch { /* timer still runs */ } };
  function beep() {
    const ctx = audio.current; if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain(); g.gain.value = 0.2; o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.8);
  }
  function start(kind: 'focus' | 'break', length: number) {
    audio.current ??= new AudioContext(); audio.current.resume(); // unlocked by this tap
    finishing.current = false; setMessage('');
    setTimer({ kind, minutes: length, endsAt: Date.now() + length * 60000, goal, course });
  }
  async function finish(t: Timer) {
    if (finishing.current) return;
    finishing.current = true;
    if (t.kind === 'break') { setTimer(null); setMessage('Break over. Ready when you are.'); return; }
    const spent = studied(t);
    if (spent < 1) { setTimer(null); setMessage('Under a minute, so nothing was recorded.'); return; }
    const ok = await act(() => db.insert('study_sessions', { minutes: spent, course_id: t.course || null, focus_goal: t.goal || null, notes: notes.trim() || null, started_at: new Date(Date.now() - spent * 60000).toISOString() }));
    if (ok) { setTimer(null); setNotes(''); setGoal(''); setMessage(`Saved ${spent} minutes. Take a break.`); }
    else { setTimer({ ...t, left: remaining(t) }); setMessage('The session was not saved. Press Finish to try again.'); finishing.current = false; }
  }
  useEffect(() => {
    const i = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(i);
  }, []);
  useEffect(() => { if (timer && timer.left === undefined && remaining(timer) === 0 && !finishing.current) { beep(); finish(timer); } });

  const startOfDay = new Date().setHours(0, 0, 0, 0), weekAgo = Date.now() - 7 * 864e5;
  const total = (from: number) => sessions.filter((s) => +new Date(s.started_at) >= from).reduce((sum, s) => sum + s.minutes, 0);
  const name = (id: string) => courses.find((c) => c.id === id)?.code || courses.find((c) => c.id === id)?.title || 'General';
  const byCourse = Object.entries(sessions.reduce<Record<string, number>>((m, s) => { m[name(s.course_id)] = (m[name(s.course_id)] ?? 0) + s.minutes; return m; }, {}));
  const apps: { name: string; url: string }[] = settings.apps ?? [];
  const daily = Number(settings.dailyGoal) || 0;

  function addApp(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form), url = String(f.get('url')).trim();
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url) || /^(javascript|data|vbscript):/i.test(url)) return setMessage('Enter a web address or app link, such as https://… or shortcuts://…');
    save({ apps: [...apps, { name: String(f.get('name')).trim(), url }] }).then((ok) => ok && form.reset());
  }

  return (
    <>
      <section className="card voice" onPointerDown={() => { audio.current ??= new AudioContext(); audio.current.resume(); }}>
        {timer ? <>
          <p>{timer.kind === 'focus' ? `Focus${timer.goal ? `: ${timer.goal}` : ''}` : 'Break'}</p>
          <p className="timer" role="timer">{clockText(remaining(timer))}</p>
          <div className="row center-row">
            {timer.left ? <button className="primary" onClick={() => setTimer({ ...timer, endsAt: Date.now() + timer.left!, left: undefined })}>Resume</button>
              : <button onClick={() => setTimer({ ...timer, left: remaining(timer) })}>Pause</button>}
            {timer.kind === 'focus' && <button onClick={() => finish(timer)}>Finish and save</button>}
            <button onClick={() => confirm('Discard this timer without saving?') && setTimer(null)}>Discard</button>
          </div>
          {timer.kind === 'focus' && <textarea rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Session notes" aria-label="Session notes" />}
        </> : <>
          <div className="row center-row">
            <input value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={200} placeholder="Focus goal" aria-label="Focus goal" />
            <select value={course} onChange={(e) => setCourse(e.target.value)} aria-label="Course"><option value="">No course</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.code || c.title}</option>)}</select>
          </div>
          <div className="row center-row">
            <button className="primary" onClick={() => start('focus', 25)}>25-minute Pomodoro</button>
            <button className="primary" onClick={() => start('focus', 50)}>50-minute session</button>
          </div>
          <div className="row center-row">
            <label>Custom minutes <input type="number" min={1} max={240} value={minutes} onChange={(e) => setMinutes(+e.target.value)} /></label>
            <button onClick={() => minutes >= 1 && minutes <= 240 ? start('focus', minutes) : setMessage('Choose 1 to 240 minutes.')}>Start custom</button>
            <button onClick={() => start('break', 5)}>5-minute break</button><button onClick={() => start('break', 15)}>15-minute break</button>
          </div>
        </>}
        {message && <p role="status">{message}</p>}
        <p className="muted">The chime only sounds while this screen is open. The countdown stays accurate if you leave.</p>
      </section>
      {error && <div className="banner bad" role="alert">{error}</div>}
      <div className="stats">
        <div className="card"><b>{total(startOfDay)}</b>Minutes today{daily ? ` of ${daily}` : ''}</div>
        <div className="card"><b>{total(weekAgo)}</b>Last 7 days</div>
        <div className="card"><b>{total(0)}</b>All time</div>
        <div className="card"><button onClick={() => { const v = Number(prompt('Daily focus goal in minutes', String(daily || 120))); if (v > 0 && v <= 1440) save({ dailyGoal: Math.round(v) }); }}>Set daily goal</button></div>
      </div>
      <div className="grid">
        <section className="card"><h2>History</h2>{!sessions.length && <p className="muted">No sessions yet.</p>}
          <ul className="tasks">{sessions.slice(0, 20).map((s) => <li key={s.id}><span>{s.minutes} min · {name(s.course_id)}{s.focus_goal && ` · ${s.focus_goal}`}<small>{when(s.started_at)}{s.notes && ` — ${s.notes}`}</small></span>
            <button onClick={() => confirm('Delete this session?') && act(() => db.remove('study_sessions', s.id))}>Delete</button></li>)}</ul></section>
        <section className="card"><h2>By course</h2>{byCourse.length ? <ul>{byCourse.map(([c, m]) => <li key={c}>{c}: {m} minutes</li>)}</ul> : <p className="muted">Nothing yet.</p>}</section>
        <section className="card"><h2>Study playlist</h2><p className="muted">“Start studying” plays this Spotify playlist of yours.</p>
          <form className="row" onSubmit={(e) => { e.preventDefault(); const value = String(new FormData(e.currentTarget).get('playlist')).trim(); save({ studyPlaylist: value }).then((ok) => ok && setMessage('Study playlist saved.')); }}>
            <input name="playlist" key={settings.studyPlaylist} defaultValue={settings.studyPlaylist} maxLength={100} placeholder="Playlist name" aria-label="Study playlist" /><button>Save</button></form></section>
        <section className="card"><h2>My study apps</h2><p className="muted">A web app cannot see what is installed, so add the links you use.</p>
          <ul className="tasks">{apps.map((a, i) => <li key={i}><a className="button" href={a.url} target="_blank" rel="noreferrer">Open {a.name}</a><button onClick={() => save({ apps: apps.filter((_, j) => j !== i) })}>Remove</button></li>)}</ul>
          <form className="row" onSubmit={addApp}><input name="name" required maxLength={40} placeholder="App name" aria-label="App name" /><input name="url" required maxLength={300} placeholder="Link" aria-label="App link" /><button>Add app</button></form></section>
      </div>
    </>
  );
}
