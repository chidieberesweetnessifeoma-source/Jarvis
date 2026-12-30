import { useEffect, useState, type FormEvent } from 'react';
import { Mic, Volume2 } from 'lucide-react';
import { db, supabase, type Row } from '../lib/data';
import { offsetNow, openStudyMode, startStudyTimer } from '../lib/assist';
import { connected, spotify } from '../lib/spotify';
import { useSettings } from '../lib/settings';
import { dailyBriefing } from '../../shared/study';
import { groupTasks, parseCommand, type SectionId } from '../lib/logic';
import type { Health } from '../App';
import { TaskList } from './Tasks';

type Props = { data: Record<string, Row[]>; act: (f: () => Promise<unknown>) => Promise<boolean>; go: (id: SectionId) => void; name?: string; health: Health };
const when = (s: string) => new Date(s).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

export default function CommandCentre({ data, act, go, name, health }: Props) {
  const [now, setNow] = useState(new Date());
  const [text, setText] = useState('');
  const [reply, setReply] = useState('');
  const [listening, setListening] = useState(false);
  const [brief, setBrief] = useState('');
  const { settings } = useSettings();
  function morningBriefing() {
    const text = dailyBriefing({ classes: data.timetable_events, assignments: data.assignments, exams: data.examinations, tasks: data.tasks, reminders: data.reminders, events: data.calendar_events, cards: data.flashcards, blocks: data.study_blocks }, new Date(), offsetNow());
    setBrief(text);
    speak(text); // spoken straight from the tap, which iPad requires
  }
  async function startStudying() {
    await startStudyTimer({ minutes: 25 });
    const playlist = String(settings.studyPlaylist ?? '').trim().toLowerCase();
    const user = supabase ? (await supabase.auth.getSession()).data.session?.user.id ?? '' : '';
    if (playlist && connected(user)) {
      try {
        const api = spotify(user);
        const [lists, devices] = await Promise.all([api.playlists(), api.devices()]);
        const list = lists.find((l) => l.name.toLowerCase() === playlist) ?? lists.find((l) => l.name.toLowerCase().includes(playlist));
        if (!list) throw new Error(`No playlist called ${settings.studyPlaylist}.`);
        await api.play((devices.find((d) => d.active) ?? devices[0])?.id, { playlist: list.uri });
      } catch (e) { setReply(`Timer started. Music did not: ${(e as Error).message}`); return; }
    }
    openStudyMode();
  }
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30_000); return () => { clearInterval(t); window.speechSynthesis?.cancel(); }; }, []);

  const { tasks = [], calendar_events: events = [], assignments = [], study_sessions: study = [], personal_goals: goals = [] } = data;
  const g = groupTasks(tasks, now);
  const h = now.getHours();
  const greeting = `Good ${h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'}${name ? `, ${name}` : ''}.`;
  const weekAgo = now.getTime() - 7 * 864e5;
  const doneThisWeek = g.completed.filter((t) => new Date(t.completed_at).getTime() > weekAgo).length;
  const upcoming = events.filter((e) => new Date(e.starts_at) >= now).sort((a, b) => a.starts_at.localeCompare(b.starts_at)).slice(0, 5);
  const deadlines = assignments.filter((a) => !a.completed_at && a.due_at).sort((a, b) => a.due_at.localeCompare(b.due_at)).slice(0, 5);
  const minutes = study.filter((s) => new Date(s.started_at).getTime() > weekAgo).reduce((sum, s) => sum + s.minutes, 0);
  const recent = [...tasks].sort((a, b) => String(b.completed_at ?? b.created_at).localeCompare(String(a.completed_at ?? a.created_at))).slice(0, 5);

  async function run(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return setReply('Type a command first.');
    const c = parseCommand(text);
    if (c.type === 'open') return go(c.id);
    if (c.type === 'add') {
      if (await act(() => db.insert('tasks', { title: c.title }))) { setReply(`Task saved: ${c.title}`); setText(''); }
      return;
    }
    if (!supabase) return setReply('Chat needs sign-in. Here I understand “add task …” and “open …”.');
    try { sessionStorage.setItem('jarvis:draft', text.trim()); } catch { /* the box will just be empty */ }
    go('chat'); // the message is waiting there; you press Send
  }

  // Browser dictation only; this is not the live voice conversation of Phase 3.
  function dictate() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return setReply('Dictation is not supported in this browser. You can type instead.');
    const rec = new SR();
    rec.onresult = (ev: any) => setText(ev.results[0][0].transcript);
    rec.onerror = (ev: any) => setReply(`Dictation failed (${ev.error}). You can type instead.`);
    rec.onend = () => setListening(false);
    setListening(true); setReply(''); rec.start();
  }

  function speak(text: string) {
    if (!('speechSynthesis' in window)) return setReply('This browser cannot read text aloud.');
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  }

  const list = (rows: Row[], empty: string, line: (r: Row) => string) =>
    rows.length ? <ul>{rows.map((r) => <li key={r.id}>{line(r)}</li>)}</ul> : <p className="muted">{empty}</p>;

  return (
    <>
      <header className="hero">
        <div className="orb" aria-hidden />
        <div><h1>{greeting}</h1><p className="muted">{now.toLocaleString([], { dateStyle: 'full', timeStyle: 'short' })}</p></div>
      </header>

      <form className="card row" onSubmit={run}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Try: add task Read Chapter 2" aria-label="Command" maxLength={220} />
        <button type="button" onClick={dictate} disabled={listening} aria-label="Dictate a command"><Mic size={18} />{listening ? 'Listening…' : 'Dictate'}</button>
        <button className="primary">Run</button>
        {reply && <p role="status" className="full">{reply}</p>}
      </form>

      <div className="actions">
        <button onClick={() => go('voice')}>Talk to JARVIS</button>
        <button onClick={() => go('chat')}>Chat with JARVIS</button>
        <button onClick={startStudying}>Start studying</button>
        <button onClick={() => go('tasks')}>Add Task</button>
        <button onClick={morningBriefing}>Morning briefing</button>
        <button onClick={() => go('academic')}>Open Academic Centre</button>
        <button onClick={() => go('calendar')}>View Calendar</button>
        <button onClick={() => go('goals')}>Manage Goals</button>
      </div>

      {brief && <section className="card"><h2>Morning briefing</h2><p>{brief}</p>
        <button onClick={() => speak(brief)}><Volume2 size={18} />Read again</button><button onClick={() => speechSynthesis.cancel()}>Stop</button></section>}

      <div className="stats">
        <div className="card"><b>{g.overdue.length + g.today.length + g.upcoming.length}</b>Open tasks</div>
        <div className="card"><b>{g.overdue.length}</b>Overdue</div>
        <div className="card"><b>{doneThisWeek}</b>Completed, last 7 days</div>
        <div className="card"><b>{minutes}</b>Study minutes, last 7 days</div>
      </div>

      <div className="grid">
        <section className="card"><h2>Outstanding tasks</h2><TaskList tasks={[...g.overdue, ...g.today, ...g.upcoming].slice(0, 5)} act={act} empty="No open tasks." /></section>
        <section className="card"><h2>Upcoming events</h2>{list(upcoming, 'No upcoming events.', (e) => `${e.title} — ${when(e.starts_at)}`)}</section>
        <section className="card"><h2>Academic deadlines</h2>{list(deadlines, 'No assignment deadlines.', (a) => `${a.title} — ${when(a.due_at)}`)}</section>
        <section className="card"><h2>Personal goals</h2>{list(goals.slice(0, 5), 'No goals saved.', (x) => `${x.title} — ${x.progress}%`)}</section>
        <section className="card"><h2>Recent activity</h2>{list(recent, 'Nothing yet.', (t) => `${t.completed_at ? 'Completed' : 'Added'}: ${t.title}`)}</section>
        <section className="card"><h2>JARVIS connection status</h2><ul>
          <li>Database: {supabase ? 'Supabase, signed in' : 'Not configured (local mode)'}</li>
          <li>Server: {health === 'checking' ? 'Checking…' : health === 'offline' ? 'Unreachable' : 'Online'}</li>
          <li>AI chat: {typeof health !== 'object' ? 'Unknown' : health.aiKey && supabase ? 'Key configured (Gemini)' : 'Not configured'}</li>
          <li>Live voice: {typeof health !== 'object' ? 'Unknown' : health.aiKey && supabase ? 'Ready to try' : 'Not configured'}</li>
        </ul></section>
      </div>
    </>
  );
}
