import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Mic, MicOff, PhoneOff, Square } from 'lucide-react';
import { supabase } from '../lib/data';
import { VoiceSession, type Line, type Practice, type State } from '../lib/voice';
import { startStudyTimer } from '../lib/assist';
import { linked } from '../components/linked';
import type { Health } from '../App';
import { holdMusic, releaseMusic, spotifyHeader, type Held, type MusicChange } from '../lib/spotify';

const LABEL: Record<State, string> = { idle: 'Not connected', connecting: 'Connecting…', listening: 'Listening', thinking: 'Thinking…', speaking: 'Speaking' };

export default function Voice({ health, changed, practice, onEnd, onBoard, frame, onOpen }: { health: Health; changed: () => void; practice?: Practice; onEnd?: (lines: Line[]) => void; onBoard?: (args: unknown) => void; frame?: () => string | null; onOpen?: (page: string) => void }) {
  const [state, setState] = useState<State>('idle');
  const [lines, setLines] = useState<Line[]>([]);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [text, setText] = useState('');
  const session = useRef<VoiceSession | null>(null);
  const held = useRef<Promise<Held> | null>(null); // music paused for this conversation
  const releasing = useRef<Promise<unknown>>(Promise.resolve());
  const end = useRef<HTMLDivElement>(null);
  const live = state !== 'idle';

  /** Keeps the transcript in chat history. Reports only what the database confirms. */
  async function save(s: VoiceSession) {
    if (!s.lines.length) return;
    const lines = s.lines; s.lines = [];
    onEnd?.(lines);
    const label = practice?.mode === 'hud' ? 'Command Mode' : practice?.mode === 'class' ? 'Live classroom' : practice?.mode === 'sight' ? 'JARVIS Sight' : practice?.mode === 'client' ? 'Client interview' : practice?.mode === 'trial' ? 'Virtual courtroom' : practice?.mode === 'moot' ? 'Moot practice' : practice ? 'Oral practice' : 'Voice';
    const convo = await supabase!.from('conversations').insert({ title: `${label}, ${new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` }).select('id').single();
    const t = Date.now();
    const result = convo.error ? convo : await supabase!.from('messages').insert(lines.filter((l) => l.content.trim()).map((l, i) => ({ conversation_id: convo.data.id, role: l.role, content: l.content, created_at: new Date(t + i).toISOString() })));
    setNote(result.error ? `The transcript was not saved: ${result.error.message}` : 'Transcript saved to JARVIS Chat history.');
  }

  function stop() { session.current?.stop(); }

  useEffect(() => {
    const hidden = () => { if (document.hidden && session.current) { stop(); setError('Voice ended because the app went into the background.'); } };
    document.addEventListener('visibilitychange', hidden);
    return () => { document.removeEventListener('visibilitychange', hidden); stop(); };
  }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [lines]);

  async function userId() { return (await supabase!.auth.getSession()).data.session?.user.id ?? ''; }

  /** Runs once when a conversation ends, however it ends. */
  function finish(s: VoiceSession, change: MusicChange) {
    save(s);
    releasing.current = (async () => {
      await s.settled(); // a "pause" still on its way must be known before deciding
      const was = held.current ? await held.current : null;
      if (session.current) return; // a new conversation has started and keeps the music paused
      held.current = null;
      if (!(await releaseMusic(await userId(), was, change, () => !session.current))) setNote('Spotify did not start by itself. Press play in the Spotify app or on the Media page.');
      else if (session.current && was) held.current = Promise.resolve(was);
    })();
  }

  function start() {
    setError(''); setNote(''); setLines([]); setMuted(false);
    held.current ??= releasing.current.then(userId).then(holdMusic);
    const change: MusicChange = {};
    let over = false;
    const s: VoiceSession = new VoiceSession({
      state: (v) => { setState(v); if (v === 'idle' && !over) { over = true; if (session.current === s) session.current = null; finish(s, change); } },
      lines: setLines, error: setError, changed, board: onBoard, frame, open: onOpen,
      client: (c) => {
        if (c.music !== undefined) change.music = c.music;
        if (c.paused !== undefined) change.paused = c.paused;
        if (c.study) startStudyTimer(c.study);
      },
      yielded: () => setError('Voice closed so your music can play without disturbing the microphone. Tap Start to talk again.'),
      authorise: async () => {
        const { data } = await supabase!.auth.getSession();
        return { 'content-type': 'application/json', Authorization: `Bearer ${data.session?.access_token}`, ...(await spotifyHeader(data.session?.user.id ?? '')) };
      },
    }, practice);
    session.current = s;
    s.start(volume);
  }
  function type(e: FormEvent) {
    e.preventDefault();
    if (text.trim()) { session.current?.sendText(text.trim()); setText(''); }
  }

  if (!supabase) return <section className="card"><p>Live voice needs sign-in, so it is off in local mode.</p></section>;
  if (health === 'offline') return <section className="card"><p>The server cannot be reached. Check your internet connection, then reload.</p></section>;
  if (health !== 'checking' && !health.aiKey) return <section className="card"><p>Add GEMINI_API_KEY in Vercel, then redeploy.</p></section>;

  return (
    <>
      <p className="muted">Free Gemini tier: Google may use and review what you say here. Voice works only while this screen is open.</p>
      <section className="card voice">
        <div className={`core ${state}`} aria-hidden />
        <p role="status">{LABEL[state]}</p>
        <p className="muted">Microphone: {!live || state === 'connecting' ? 'off' : muted ? 'muted' : 'on'}</p>
        <div className="row center-row">
          {!live && <button className="primary" onClick={start}><Mic size={18} />{practice?.mode === 'hud' ? 'Wake JARVIS' : practice ? 'Start practice' : 'Start conversation'}</button>}
          {live && <>
            <button onClick={() => { session.current?.setMuted(!muted); setMuted(!muted); }} disabled={state === 'connecting'}>{muted ? <Mic size={18} /> : <MicOff size={18} />}{muted ? 'Unmute' : 'Mute'}</button>
            <button onClick={() => session.current?.stopSpeaking()} disabled={state !== 'speaking'}><Square size={18} />Stop speaking</button>
            {practice && practice.mode !== 'sight' && practice.mode !== 'class' && practice.mode !== 'hud' && <button onClick={() => session.current?.sendText('I rest my case. Please give me your feedback.')} disabled={state === 'connecting'}>Get feedback</button>}
            <button className="danger" onClick={stop}><PhoneOff size={18} />End conversation</button>
          </>}
        </div>
        <label className="row center-row">Voice volume
          <input type="range" min="0" max="1" step="0.1" value={volume} onChange={(e) => { setVolume(+e.target.value); session.current?.setVolume(+e.target.value); }} /></label>
      </section>
      {error && <div className="banner bad" role="alert">{error} {!practice && <a href="#/chat">Use text chat instead</a>}</div>}
      {note && <div className="banner" role="status">{note}</div>}
      <section className="card chat" aria-live="polite">
        {!lines.length && <p className="muted">The live transcript appears here.</p>}
        {lines.map((l, i) => <p key={i} className={`bubble ${l.role}`}>{linked(l.content)}</p>)}
        <div ref={end} />
      </section>
      {live && state !== 'connecting' && <form className="card row" onSubmit={type}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Or type to JARVIS" aria-label="Type to JARVIS" />
        <button>Send</button>
      </form>}
    </>
  );
}
