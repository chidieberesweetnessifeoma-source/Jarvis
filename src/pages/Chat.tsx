import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { supabase, type Row } from '../lib/data';
import type { Health } from '../App';
import { spotifyHeader } from '../lib/spotify';
import { startStudyTimer } from '../lib/assist';
import { linked } from '../components/linked';

export default function Chat({ health, changed }: { health: Health; changed: () => void }) {
  const [convos, setConvos] = useState<Row[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [messages, setMessages] = useState<{ role: string; content: string }[]>([]);
  const [text, setText] = useState(() => { try { const t = sessionStorage.getItem('jarvis:draft') ?? ''; sessionStorage.removeItem('jarvis:draft'); return t; } catch { return ''; } });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const end = useRef<HTMLDivElement>(null);

  async function loadConvos() {
    const { data, error } = await supabase!.from('conversations').select('*').order('created_at', { ascending: false });
    if (error) setError(`Could not load history: ${error.message}`); else setConvos(data);
  }
  useEffect(() => { if (supabase) loadConvos(); }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [messages, busy]);

  async function open(id: string | null) {
    setCurrent(id); setMessages([]); setError('');
    if (!id) return;
    const { data, error } = await supabase!.from('messages').select('role,content').eq('conversation_id', id).order('created_at');
    if (error) setError(`Could not load that conversation: ${error.message}`); else setMessages(data);
  }
  async function remove() {
    if (!current || !confirm('Delete this conversation?')) return;
    const { error } = await supabase!.from('conversations').delete().eq('id', current);
    if (error) return setError(`Delete failed: ${error.message}`);
    await open(null); loadConvos();
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true); setError(''); setText('');
    setMessages((m) => [...m, { role: 'user', content: message }]);
    try {
      const { data } = await supabase!.auth.getSession();
      const min = -new Date().getTimezoneOffset();
      const offset = `${min < 0 ? '-' : '+'}${String(Math.floor(Math.abs(min) / 60)).padStart(2, '0')}:${String(Math.abs(min) % 60).padStart(2, '0')}`;
      const res = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${data.session?.access_token}`, ...(await spotifyHeader(data.session?.user.id ?? '')) }, body: JSON.stringify({ message, conversationId: current, offset }) });
      const body = await res.json().catch(() => ({}));
      if (body.client?.study) startStudyTimer(body.client.study);
      if (body.actions?.length) changed();
      if (!res.ok) throw new Error([body.error ?? `Server error ${res.status}`, ...(body.actions ?? []).map((a: string) => `Already done: ${a}`)].join(' '));
      setCurrent(body.conversationId);
      setMessages((m) => [...m, { role: 'assistant', content: [body.reply, ...body.actions.map((a: string) => `✓ ${a}`)].join('\n') }]);
      loadConvos();
    } catch (err) {
      setError((err as Error).message);
      setMessages((m) => m.slice(0, -1)); setText(message);
    } finally { setBusy(false); }
  }

  if (!supabase) return <section className="card"><p>Chat needs sign-in, so it is off in local mode.</p></section>;
  if (health === 'offline') return <section className="card"><p>The server cannot be reached. Check your internet connection, then reload.</p></section>;
  if (health !== 'checking' && !health.aiKey) return <section className="card"><p>Add GEMINI_API_KEY in Vercel (Settings, Environment Variables), then redeploy.</p></section>;

  return (
    <>
      <p className="muted">Free Gemini tier: Google may use and review what you type here. Do not share anything confidential. Web searches also go to Tavily.</p>
      <div className="row actions">
        <select value={current ?? ''} disabled={busy} onChange={(e) => open(e.target.value || null)} aria-label="Conversation">
          <option value="">New conversation</option>
          {convos.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
        {current && <button onClick={remove} disabled={busy}><Trash2 size={16} />Delete</button>}
      </div>
      <section className="card chat" aria-live="polite">
        {!messages.length && <p className="muted">Try: “I need to finish my reading by Friday at 5pm”, “What does my contract handout say about offer?” or “Search the web for recent Nigerian maritime law news”.</p>}
        {messages.map((m, i) => <p key={i} className={`bubble ${m.role}`}>{linked(m.content)}</p>)}
        {busy && <p className="bubble muted">Thinking…</p>}
        <div ref={end} />
      </section>
      {error && <div className="banner bad" role="alert">{error}</div>}
      <form className="card row" onSubmit={send}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} placeholder="Message JARVIS" aria-label="Message" />
        <button className="primary" disabled={busy}>Send</button>
      </form>
    </>
  );
}
