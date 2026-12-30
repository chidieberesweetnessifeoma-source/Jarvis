import { useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { db, supabase, TABLES } from '../lib/data';
import { forget, pending } from '../lib/offline';
import { disable } from '../lib/push';
import { connected, disconnect } from '../lib/spotify';
import AlertSettings from '../components/AlertSettings';
import { useSettings } from '../lib/settings';
import type { Health, Theme } from '../App';

const THEMES: [Theme, string][] = [['cyber', 'Cyber Night'], ['quantum', 'Quantum Glass'], ['arctic', 'Arctic Intelligence'], ['minimal', 'Minimal Professional']];

export function Settings({ theme, setTheme, session, health }: { theme: Theme; setTheme: (t: Theme) => void; session: Session | null; health: Health }) {
  const [msg, setMsg] = useState('');
  const { settings, save, error } = useSettings();
  async function saveName(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const display_name = String(new FormData(e.currentTarget).get('name')).trim();
    const { error } = await supabase!.auth.updateUser({ data: { display_name } });
    const second = error ? null : await supabase!.from('profiles').update({ display_name }).eq('id', session!.user.id);
    setMsg(error?.message ?? second?.error?.message ?? 'Name saved.');
  }
  return (
    <div className="grid">
      <section className="card"><h2>Appearance</h2>
        {THEMES.map(([id, label]) => <button key={id} className={theme === id ? 'primary' : ''} aria-pressed={theme === id} onClick={() => setTheme(id)}>{label}</button>)}
      </section>
      <section className="card"><h2>Profile and account</h2>
        {session ? <>
          <p>Signed in as {session.user.email}</p>
          <form className="row" onSubmit={saveName}><input name="name" maxLength={80} required defaultValue={session.user.user_metadata?.display_name} aria-label="Display name" /><button>Save name</button></form>
          {msg && <p role="status">{msg}</p>}
          <button onClick={async () => { if (pending(session.user.id).length && !confirm('Some changes have not been sent yet. They stay on this device until you sign in again. Sign out?')) return; await disable().catch(() => {}); disconnect(session.user.id); await supabase!.auth.signOut(); }}>Sign out</button>
        </> : <p className="muted">Accounts need Supabase. You are in local mode.</p>}
      </section>
      {session && <section className="card"><h2>JARVIS permissions</h2>
        <label className="row"><input type="checkbox" checked={!!settings.jarvisFinance} onChange={(e) => save({ jarvisFinance: e.target.checked })} />Let JARVIS read and record my finances</label>
        <p className="muted">Off by default. When on, figures you ask about are sent to Gemini's free tier, which may use and review them.</p>
        {error && <p role="alert">{error}</p>}
      </section>}
      {session && <AlertSettings />}
      <section className="card"><h2>Connected services</h2><ul>
        <li>Supabase: {supabase ? 'Connected' : 'Not configured'}</li>
        <li>Gemini key on server: {typeof health === 'object' ? (health.aiKey ? 'Present' : 'Not configured') : health === 'checking' ? 'Checking…' : 'Server unreachable'}</li>
        <li>Web research key on server: {typeof health === 'object' ? (health.searchKey ? 'Present' : 'Not configured') : health === 'checking' ? 'Checking…' : 'Server unreachable'}</li>
        <li>Apple Shortcuts: run by you from the Automation Centre</li>
        <li>Spotify: {connected(session?.user.id ?? '') ? 'Connected on this device' : 'Not connected (set up in Media)'}</li>
        <li>Notion: Not connected. Apple Calendar: file export only</li>
      </ul><p className="muted">Memory is controlled in the Memory Centre. Voice and notification settings appear when those features are built.</p></section>
    </div>
  );
}

export function Security({ session }: { session: Session | null }) {
  const [msg, setMsg] = useState('');
  async function exportData() {
    try {
      const out: Record<string, unknown> = {};
      for (const t of TABLES) out[t] = await db.list(t).catch(async (e) => {
        // preferences has no created_at column to sort by
        if (!supabase) throw e;
        const r = await supabase.from(t).select('*'); if (r.error) throw new Error(r.error.message); return r.data;
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }));
      a.download = 'jarvis-export.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      setMsg('Export created.');
    } catch (e) { setMsg(`Export failed: ${(e as Error).message}`); }
  }
  async function erase() {
    const question = session ? 'Permanently delete your account and all its data?' : 'Delete all JARVIS data in this browser?';
    if (!confirm(question) || prompt('Type DELETE to confirm') !== 'DELETE') return;
    if (session) {
      if (!navigator.onLine) return setMsg('Connect to the internet to delete your account.');
      const files = await supabase!.from('uploaded_files').select('storage_path');
      if (files.error) return setMsg(`Deletion failed: ${files.error.message}`);
      if (files.data.length) {
        const removed = await supabase!.storage.from('files').remove(files.data.map((f) => f.storage_path));
        if (removed.error) return setMsg(`Deletion failed, your files could not be removed: ${removed.error.message}`);
      }
      const { error } = await supabase!.rpc('delete_own_account');
      if (error) return setMsg(`Deletion failed: ${error.message}`);
      forget(session.user.id, true);
      disconnect(session.user.id);
      await supabase!.auth.signOut({ scope: 'local' });
    } else {
      TABLES.forEach((t) => localStorage.removeItem(`jarvis:${t}`));
      location.reload();
    }
  }
  return (
    <div className="grid">
      <section className="card"><h2>Protection</h2><p>{session ? 'Signed in. Database rules limit every record to its owner.' : 'Local mode has no sign-in. Anyone using this browser can see your data.'}</p></section>
      <section className="card"><h2>Your data</h2><button onClick={exportData}>Export my data</button>
        <button className="danger" onClick={erase}>{session ? 'Delete my account' : 'Delete local data'}</button>
        {msg && <p role="status">{msg}</p>}</section>
    </div>
  );
}
