import { type FormEvent, useEffect, useState } from 'react';
import { useSettings } from '../lib/settings';
import { supabase } from '../lib/data';

type Link = { title: string; url: string; playlist: string };
export const safeLink = (url: string) => /^(https:\/\/|spotify:|music:)/i.test(url);

type Playlist = { name: string; uri: string };
type Playback = { playing: boolean; track: { title: string; artists: string[]; album: string | null; url?: string | null } | null; volume: number | null };

async function spotifyRequest(body: Record<string, unknown>) {
  const session = (await supabase!.auth.getSession()).data.session;
  if (!session) throw new Error('Sign in to connect Spotify.');
  const r = await fetch('/api/spotify', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.error) throw new Error(data.error ?? 'Spotify could not be reached.');
  return data;
}

function SpotifyControls() {
  const [status, setStatus] = useState<'loading' | 'unconfigured' | 'disconnected' | 'connected'>(supabase ? 'loading' : 'unconfigured');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [lists, setLists] = useState<Playlist[]>([]);
  const [selected, setSelected] = useState('');

  async function refresh() {
    const p = await spotifyRequest({ action: 'now_playing' });
    setPlayback(p);
  }
  useEffect(() => {
    if (!supabase) return;
    const params = new URLSearchParams(location.search);
    if (params.has('spotify')) {
      setMessage(params.get('spotify') === 'connected' ? 'Spotify connected.' : 'Spotify connection failed or was cancelled. Try again.');
      params.delete('spotify');
      history.replaceState(null, '', location.pathname + (params.size ? '?' + params : '') + location.hash);
    }
    spotifyRequest({ action: 'status' }).then(async (s) => {
      setStatus(!s.configured ? 'unconfigured' : s.connected ? 'connected' : 'disconnected');
      if (s.connected) {
        try { await refresh(); } catch (e) { setMessage((e as Error).message); }
      }
    }).catch((e) => { setStatus('unconfigured'); setMessage(e.message); });
  }, []);

  async function run(body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      const result = await spotifyRequest(body);
      if (body.action === 'connect') { location.assign(result.url); return; }
      if (body.action === 'disconnect') { setStatus('disconnected'); setPlayback(null); setLists([]); setSelected(''); setMessage('Spotify disconnected.'); return; }
      if (body.action === 'playlists') { setLists(result.playlists); setSelected(result.playlists[0]?.uri ?? ''); return; }
      if (body.action === 'now_playing') setPlayback(result);
      else await refresh();
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="card"><h2>Spotify and media shortcuts</h2>
    <p><span className="tag">{status === 'loading' ? 'Checking connection…' : status === 'connected' ? 'Spotify connected' : 'Spotify account not connected'}</span></p>
    {!supabase ? <p className="muted">Sign in with Supabase to connect Spotify.</p>
      : status === 'unconfigured' ? <p className="muted">Spotify needs server credentials and the Spotify database migration. See the setup guide.</p>
      : status === 'disconnected' ? <button className="primary" disabled={busy} onClick={() => run({ action: 'connect' })}>Connect Spotify</button>
      : status === 'connected' && <>
        <p className="muted">{playback?.track ? `${playback.track.title} · ${playback.track.artists.join(', ')} · ${playback.track.album ?? 'Unknown album'}` : 'No track information loaded.'}</p>
        {playback?.track?.url && <a href={playback.track.url} target="_blank" rel="noreferrer">Open in Spotify</a>}
        <div className="row actions">
          {(['previous', 'resume', 'pause', 'next', 'now_playing'] as const).map((action) => <button key={action} disabled={busy} onClick={() => run({ action })}>
            {{ previous: 'Previous', resume: 'Resume', pause: 'Pause', next: 'Next', now_playing: 'Refresh' }[action]}</button>)}
        </div>
        <form className="row" onSubmit={(e) => { e.preventDefault(); const percent = Number(new FormData(e.currentTarget).get('volume')); run({ action: 'volume', percent }); }}>
          <input key={playback?.volume ?? 'volume'} name="volume" type="number" min="0" max="100" required defaultValue={playback?.volume ?? 50} aria-label="Spotify volume percentage" />
          <button disabled={busy}>Set volume</button>
        </form>
        <button disabled={busy} onClick={() => run({ action: 'playlists' })}>Load playlists</button>
        {!!lists.length && <div className="row">
          <select aria-label="Spotify playlist" value={selected} onChange={(e) => setSelected(e.target.value)}>{lists.map((p, i) => <option key={i} value={p.uri}>{p.name}</option>)}</select>
          <button disabled={busy || !selected} onClick={() => run({ action: 'play', kind: 'playlist', query: 'playlist', uri: selected })}>Play playlist</button>
          {/^spotify:playlist:[A-Za-z0-9]+$/.test(selected) && <a href={'https://open.spotify.com/playlist/' + selected.split(':')[2]} target="_blank" rel="noreferrer">Open in Spotify</a>}
        </div>}
        <button disabled={busy} onClick={() => run({ action: 'disconnect' })}>Disconnect Spotify</button>
      </>}
    {message && <p role="status">{message}</p>}
    <a className="button" href="#/automation">Create a music shortcut in the Automation Centre</a>
  </section>;
}

export default function Media() {
  const { settings, save, error } = useSettings();
  const [problem, setProblem] = useState('');
  const links: Link[] = settings.media ?? [];
  const groups = [...new Set(links.map((l) => l.playlist))].sort();

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form), url = String(f.get('url')).trim();
    if (!safeLink(url)) return setProblem('Use a link starting with https://, spotify: or music:');
    setProblem('');
    if (await save({ media: [...links, { title: String(f.get('title')).trim(), url, playlist: String(f.get('playlist')).trim() || 'General' }] })) form.reset();
  }
  async function savePrefs(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (await save({ musicPreferences: String(new FormData(e.currentTarget).get('prefs')).trim() })) setProblem('Preferences saved.');
  }

  return (
    <>
      {error && <div className="banner bad" role="alert">{error}</div>}
      <section className="card"><h2>Add a media link</h2>
        <p className="muted">Paste a share link from Spotify, Apple Music, YouTube or any site. It opens in that app or the browser.</p>
        <form className="row" onSubmit={add}>
          <input name="title" required maxLength={80} placeholder="Title" aria-label="Title" />
          <input name="url" required maxLength={500} placeholder="https://…" aria-label="Link" />
          <input name="playlist" maxLength={40} placeholder="Playlist, e.g. Study" aria-label="Playlist" />
          <button className="primary">Add</button>
        </form>
        {problem && <p role="status">{problem}</p>}
      </section>
      {!links.length && <p className="muted">No links yet.</p>}
      {groups.map((g) => <section className="card" key={g}><h2>{g}</h2><ul className="tasks">{links.map((l, i) => l.playlist === g && safeLink(l.url) && <li key={i}>
        <a className="button" href={l.url} target="_blank" rel="noreferrer">▶ {l.title}</a>
        <button onClick={() => confirm(`Remove “${l.title}”?`) && save({ media: links.filter((_, j) => j !== i) })}>Remove</button></li>)}</ul></section>)}
      <form className="card" onSubmit={savePrefs}><h2>Music preferences</h2>
        <textarea name="prefs" rows={3} maxLength={500} key={settings.musicPreferences} defaultValue={settings.musicPreferences} placeholder="e.g. Instrumentals while studying" aria-label="Music preferences" />
        <div><button>Save preferences</button></div>
      </form>
      <SpotifyControls />
    </>
  );
}
