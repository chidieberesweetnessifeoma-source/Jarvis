import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Activity, BookOpen, Bot, Brain, Calendar, CheckSquare, FileText, Folder, GraduationCap, LayoutDashboard, Library, ClipboardList, PenLine, Briefcase, Gauge, Rocket, ShieldAlert, Gavel, Search, AudioLines, Menu, MessageSquare, Mic, Music, Settings as Cog, Shield, Target, Wallet, Zap, Building2, Presentation, Eye, Orbit, FileSearch, Hexagon, AudioWaveform, Timer, Microscope, Trophy, Scale } from 'lucide-react';
import { db, setUser, supabase, sync, type Row } from './lib/data';
import { clearFailed, failed, forget, pending } from './lib/offline';
import SyncBar from './components/SyncBar';
import { SECTIONS, type SectionId } from './lib/logic';
import Auth, { NewPassword } from './pages/Auth';
import CommandCentre from './pages/CommandCentre';
import Tasks from './pages/Tasks';
import Chat from './pages/Chat';
import Memory from './pages/Memory';
import Voice from './pages/Voice';
import Alerts from './components/Alerts';
import CalendarPage from './pages/Calendar';
import Daily from './pages/Daily';
import Notes from './pages/Notes';
import Academic from './pages/Academic';
import Revision from './pages/Revision';
import Files from './pages/Files';
import ExamHall from './pages/ExamHall';
import Mastery from './pages/Mastery';
import Autopilot from './pages/Autopilot';
import Guardian from './pages/Guardian';
import Courtroom from './pages/Courtroom';
import Firm from './pages/Firm';
import Research from './pages/Research';
import Lectures from './pages/Lectures';
import SecondBrain from './pages/Brain';
import Writing from './pages/Writing';
import Command from './pages/Command';
import Siri from './pages/Siri';
import Road from './pages/Road';
import Contracts from './pages/Contracts';
import Autopsy from './pages/Autopsy';
import Viva from './pages/Viva';
import Missions from './pages/Missions';
import Classroom from './pages/Classroom';
import Sight from './pages/Sight';
import Universe from './pages/Universe';
import PastQuestions from './pages/PastQuestions';
import Opportunities from './pages/Opportunities';
import Finance from './pages/Finance';
import Goals from './pages/Goals';
import Automation from './pages/Automation';
import Media from './pages/Media';
import { readCallback } from './lib/shortcuts';
import { CALLBACK, finishConnect } from './lib/spotify';
import { Security, Settings } from './pages/Settings';

const ICONS = { hud: Hexagon, siri: AudioWaveform, viva: Timer, autopsy: Microscope, road: Trophy, contracts: Scale, classroom: Presentation, sight: Eye, universe: Orbit, missions: Target, pastq: FileSearch, command: LayoutDashboard, chat: MessageSquare, voice: Mic, daily: Activity, academic: GraduationCap, revision: BookOpen, exam: ClipboardList, mastery: Gauge, autopilot: Rocket, guardian: ShieldAlert, firm: Building2, courtroom: Gavel, research: Search, lectures: AudioLines, brain: Library, writing: PenLine, opportunities: Briefcase, calendar: Calendar,
  tasks: CheckSquare, notes: FileText, finance: Wallet, goals: Target, automation: Zap, files: Folder, media: Music, memory: Brain, settings: Cog, security: Shield };
export type Theme = 'cyber' | 'quantum' | 'arctic' | 'minimal';
export type Health = 'checking' | 'offline' | { aiKey: boolean; searchKey?: boolean };
const fromHash = (): SectionId => SECTIONS.find(([id]) => id === location.hash.slice(2))?.[0] ?? 'command';
const stored = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };

const LAST = 'jarvis:last-user';
const readLast = (): Session | null => { try { return JSON.parse(localStorage.getItem(LAST) || 'null'); } catch { return null; } };

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabase);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      // Offline, an expired sign-in cannot be renewed. Keep showing the last user's device copy.
      const last = readLast();
      if (event === 'SIGNED_OUT') { if (last) forget(last.user.id); localStorage.removeItem(LAST); }
      else if (s) try { localStorage.setItem(LAST, JSON.stringify({ user: { id: s.user.id, email: s.user.email, user_metadata: s.user.user_metadata } })); } catch { /* offline start unavailable */ }
      setSession(s ?? (!navigator.onLine && event !== 'SIGNED_OUT' ? last : null)); setReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (!ready) return <p className="center">Loading…</p>;
  if (supabase && !session) return <Auth />;
  if (recovering) return <NewPassword done={() => setRecovering(false)} />;
  setUser(session?.user.id ?? '');
  return <Shell key={session?.user.id ?? 'local'} session={session} />;
}

function Shell({ session }: { session: Session | null }) {
  const [page, setPage] = useState<SectionId>(fromHash);
  const [menu, setMenu] = useState(false);
  const [theme, setThemeState] = useState<Theme>((stored('jarvis:theme') as Theme) || 'cyber');
  const [data, setData] = useState<Record<string, Row[]>>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [health, setHealth] = useState<Health>('checking');
  const [, setTick] = useState(0); // redraws the offline banner
  const [spotifyNotice, setSpotifyNotice] = useState('');

  const reload = useCallback(async () => {
    const tables = ['tasks', 'calendar_events', 'assignments', 'study_sessions', 'personal_goals', 'reminders', 'notes', 'folders', 'courses', 'timetable_events', 'examinations', 'grades', 'uploaded_files', 'transactions', 'budgets', 'savings_goals', 'habits', 'habit_logs', 'automations', 'automation_logs', 'flashcards', 'case_briefs', 'study_blocks', 'mock_exams', 'writings', 'opportunities', 'mastery_log', 'lectures', 'firm_matters', 'missions', 'past_reports', 'saved_reports'];
    try {
      const rows = await Promise.all(tables.map((t) => db.list(t)));
      setData(Object.fromEntries(tables.map((t, i) => [t, rows[i]])));
      setError('');
    } catch (e) { setError(`Could not load your data: ${(e as Error).message}`); }
    finally { setLoading(false); }
  }, []);

  /** Runs a change, reports the real outcome, and refreshes. */
  const act = useCallback(async (change: () => Promise<unknown>) => {
    try { await change(); await reload(); return true; }
    catch (e) { setError(`That did not save: ${(e as Error).message}`); return false; }
  }, [reload]);

  useEffect(() => { reload(); }, [reload]);
  // Send anything saved offline: on start, when the connection returns, and when the app is reopened.
  useEffect(() => {
    const retry = () => { if (navigator.onLine) sync().then((n) => { if (n) reload(); setTick((x) => x + 1); }); };
    const changed = () => setTick((x) => x + 1);
    const visible = () => { if (document.visibilityState === 'visible') retry(); };
    retry();
    const timer = setInterval(() => { if (session && pending(session.user.id).length) retry(); }, 30_000);
    addEventListener('online', retry); addEventListener('offline', changed); addEventListener('jarvis:queue', changed); document.addEventListener('visibilitychange', visible);
    return () => { clearInterval(timer); removeEventListener('online', retry); removeEventListener('offline', changed); removeEventListener('jarvis:queue', changed); document.removeEventListener('visibilitychange', visible); };
  }, [reload, session]);
  // A tapped alert can ask for a page while the app is already open.
  useEffect(() => {
    const open = (e: MessageEvent) => { if (/^\/#\/[a-z]+$/.test(e.data?.open)) location.hash = e.data.open.slice(2); };
    navigator.serviceWorker?.addEventListener('message', open);
    return () => navigator.serviceWorker?.removeEventListener('message', open);
  }, []);
  // Spotify sends the user back here after sign-in.
  useEffect(() => {
    if (location.pathname !== CALLBACK) return;
    const search = location.search;
    history.replaceState(null, '', '/#/media');
    setPage('media');
    finishConnect(search, session?.user.id ?? '', location.origin).then(setSpotifyNotice);
  }, [session]);
  // Shortcuts opens JARVIS again with the outcome of a run.
  useEffect(() => {
    const back = readCallback(location.search);
    if (!back) return;
    history.replaceState(null, '', location.pathname + location.hash);
    act(() => db.update('automation_logs', back.run, { status: back.status, detail: back.detail }));
  }, [act]);
  useEffect(() => {
    fetch('/api/health').then((r) => (r.ok ? r.json() : Promise.reject())).then((j) => setHealth({ aiKey: !!j.aiKey, searchKey: !!j.searchKey })).catch(() => setHealth('offline'));
    const onHash = () => { setPage(fromHash()); setMenu(false); };
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    if (!supabase) return;
    supabase.from('preferences').select('theme').maybeSingle().then(({ data }) => data && setThemeState(data.theme));
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('jarvis:theme', theme); } catch { /* preference only */ }
  }, [theme]);

  const setTheme = async (t: Theme) => {
    setThemeState(t);
    if (supabase) {
      const { error } = await supabase.from('preferences').upsert({ user_id: session!.user.id, theme: t });
      if (error) setError(`Theme applied here but not saved to your account: ${error.message}`);
    }
  };
  const go = (id: SectionId) => { location.hash = `/${id}`; };
  const title = SECTIONS.find(([id]) => id === page)![1];
  const name = session?.user.user_metadata?.display_name as string | undefined;

  return (
    <div className="shell">
      <button className="menu" onClick={() => setMenu(!menu)} aria-label="Toggle menu" aria-expanded={menu}><Menu /></button>
      <nav className={menu ? 'open' : ''}>
        <div className="brand"><Bot /> JARVIS</div>
        {SECTIONS.map(([id, label]) => {
          const Icon = ICONS[id];
          return <a key={id} href={`#/${id}`} className={page === id ? 'on' : ''} aria-current={page === id ? 'page' : undefined} onClick={() => setMenu(false)}><Icon size={18} />{label}</a>;
        })}
      </nav>
      <main>
        {!supabase && <div className="banner">Local mode: there is no sign-in, and data stays in this browser only. Connect Supabase to protect and sync it.</div>}
        {error && <div className="banner bad" role="alert">{error} <button onClick={reload}>Retry</button></div>}
        {session && <SyncBar online={navigator.onLine} waiting={pending(session.user.id).length} failed={failed(session.user.id)}
          retry={() => sync().then(() => { reload(); setTick((x) => x + 1); })} dismiss={() => { clearFailed(session.user.id); setTick((x) => x + 1); }} />}
        {!loading && <Alerts data={data} act={act} />}
        {page !== 'command' && <h1>{title}</h1>}
        {loading ? <p>Loading your data…</p>
          : page === 'command' ? <CommandCentre data={data} act={act} go={go} name={name} health={health} />
          : page === 'tasks' ? <Tasks tasks={data.tasks ?? []} act={act} />
          : page === 'settings' ? <Settings theme={theme} setTheme={setTheme} session={session} health={health} />
          : page === 'chat' ? <Chat health={health} changed={reload} />
          : page === 'academic' ? <Academic data={data} act={act} />
          : page === 'revision' ? <Revision data={data} act={act} health={health} changed={reload} />
          : page === 'mastery' ? <Mastery data={data} act={act} />
          : page === 'autopilot' ? <Autopilot data={data} act={act} />
          : page === 'guardian' ? <Guardian data={data} act={act} />
          : page === 'firm' ? <Firm data={data} act={act} health={health} changed={reload} />
          : page === 'courtroom' ? <Courtroom health={health} act={act} changed={reload} />
          : page === 'research' ? <Research health={health} act={act} />
          : page === 'lectures' ? <Lectures data={data} act={act} />
          : page === 'hud' ? <Command data={data} health={health} changed={reload} />
          : page === 'siri' ? <Siri />
          : page === 'road' ? <Road data={data} />
          : page === 'contracts' ? <Contracts data={data} act={act} />
          : page === 'autopsy' ? <Autopsy data={data} act={act} />
          : page === 'viva' ? <Viva data={data} act={act} />
          : page === 'missions' ? <Missions data={data} act={act} changed={reload} />
          : page === 'classroom' ? <Classroom health={health} changed={reload} />
          : page === 'sight' ? <Sight health={health} changed={reload} />
          : page === 'universe' ? <Universe data={data} />
          : page === 'pastq' ? <PastQuestions data={data} act={act} />
          : page === 'exam' ? <ExamHall data={data} act={act} />
          : page === 'brain' ? <SecondBrain act={act} />
          : page === 'writing' ? <Writing data={data} act={act} />
          : page === 'opportunities' ? <Opportunities data={data} act={act} health={health} />
          : page === 'files' ? <Files files={data.uploaded_files ?? []} act={act} />
          : page === 'finance' ? <Finance data={data} act={act} />
          : page === 'goals' ? <Goals data={data} act={act} />
          : page === 'automation' ? <Automation data={data} act={act} />
          : page === 'media' ? <Media user={session?.user.id ?? ''} notice={spotifyNotice} />
          : page === 'daily' ? <Daily data={data} act={act} />
          : page === 'calendar' ? <CalendarPage data={data} act={act} />
          : page === 'notes' ? <Notes data={data} act={act} />
          : page === 'voice' ? <Voice health={health} changed={reload} />
          : page === 'memory' ? <Memory userId={session?.user.id} />
          : page === 'security' ? <Security session={session} />
          : null}
      </main>
    </div>
  );
}
