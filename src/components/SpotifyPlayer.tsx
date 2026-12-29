import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { authorizeUrl, CALLBACK, connected, disconnect, spotify, validClientId, type Device, type Track } from '../lib/spotify';

export default function SpotifyPlayer({ user, clientId, saveClientId, notice }: { user: string; clientId: string; saveClientId: (id: string) => Promise<boolean>; notice: string }) {
  const [linked, setLinked] = useState(() => connected(user));
  const [now, setNow] = useState<{ playing: boolean; track: Track | null }>({ playing: false, track: null });
  const [devices, setDevices] = useState<Device[]>([]);
  const [chosen, setChosen] = useState('');
  const [found, setFound] = useState<Track[] | null>(null);
  const [lists, setLists] = useState<{ uri: string; name: string }[]>([]);
  const [problem, setProblem] = useState('');
  const [copied, setCopied] = useState(false);
  const redirect = location.origin + CALLBACK;
  // Use the chosen device, else the one already playing, else the first available.
  const device = (devices.find((d) => d.id === chosen) ?? devices.find((d) => d.active) ?? devices[0])?.id;

  const run = useCallback(async (job: () => Promise<unknown>) => {
    try { await job(); setProblem(''); return true; }
    catch (e) { setProblem((e as Error).message); setLinked(connected(user)); return false; }
  }, [user]);
  const refresh = useCallback(() => run(async () => {
    const api = spotify(user);
    const [state, available] = await Promise.all([api.state(), api.devices()]);
    setNow(state); setDevices(available);
  }), [run, user]);

  useEffect(() => { setLinked(connected(user)); }, [user, notice]);
  useEffect(() => {
    if (!linked) return;
    refresh();
    run(async () => setLists(await spotify(user).playlists()));
    const look = () => { if (document.visibilityState === 'visible' && navigator.onLine) refresh(); };
    const timer = setInterval(look, 8000);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', look); };
  }, [linked, refresh, run, user]);

  // Spotify takes a moment to apply a command, so look again shortly after.
  const command = async (job: () => Promise<unknown>) => { if (await run(job)) setTimeout(refresh, 700); };

  async function connect(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const id = String(new FormData(e.currentTarget).get('clientId')).trim();
    if (!validClientId(id)) return setProblem('A Client ID is 32 letters and numbers. Copy it from your app in the Spotify dashboard.');
    if (!navigator.onLine) return setProblem('Connect to the internet first.');
    if (id !== clientId && !(await saveClientId(id))) return;
    await run(async () => location.assign(await authorizeUrl(id, user, location.origin)));
  }
  async function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get('q')).trim();
    if (q) await run(async () => setFound(await spotify(user).search(q)));
  }

  return (
    <section className="card"><h2>Spotify</h2>
      {notice && <p role="status">{notice}</p>}
      {problem && <p role="alert" className="banner bad">{problem}</p>}
      {!linked ? <>
        <p><span className="tag">Not connected</span></p>
        <p className="muted">1. In your app at developer.spotify.com, add this exact Redirect URI and save:</p>
        <p className="row"><code className="pre">{redirect}</code>
          <button onClick={() => run(async () => { await navigator.clipboard.writeText(redirect); setCopied(true); })}>{copied ? 'Copied' : 'Copy'}</button></p>
        <p className="muted">2. Paste your Client ID here and press Connect. Never paste the Client secret; JARVIS does not need it.</p>
        <form className="row" onSubmit={connect}>
          <input name="clientId" key={clientId} defaultValue={clientId} maxLength={32} required placeholder="Client ID" aria-label="Spotify Client ID" autoComplete="off" />
          <button className="primary">Connect Spotify</button>
        </form>
      </> : <>
        <div className="row actions">
          {now.track?.art && <img src={now.track.art} alt="" width={64} height={64} />}
          <div>{now.track ? <><strong>{now.track.title}</strong><small>{now.track.by}</small></> : <span className="muted">Nothing is playing.</span>}</div>
        </div>
        <div className="row actions">
          <button onClick={() => command(() => spotify(user).previous(device))}>Previous</button>
          <button className="primary" onClick={() => command(() => (now.playing ? spotify(user).pause(device) : spotify(user).play(device)))}>{now.playing ? 'Pause' : 'Play'}</button>
          <button onClick={() => command(() => spotify(user).next(device))}>Next</button>
          {devices.length > 0 && <select aria-label="Play on" value={device} onChange={(e) => { setChosen(e.target.value); command(() => spotify(user).transfer(e.target.value)); }}>
            {devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}
        </div>
        {!devices.length && <p className="muted">No device found. Open the Spotify app, play any song once, then come back.</p>}
        <form className="row" onSubmit={search}><input name="q" maxLength={100} placeholder="Search for a song" aria-label="Search Spotify" /><button>Search</button></form>
        {found && !found.length && <p className="muted">No songs found.</p>}
        {!!found?.length && <ul className="tasks">{found.map((t) => <li key={t.uri}><span>{t.title}<small>{t.by}</small></span>
          <button aria-label={`Play ${t.title}`} onClick={() => command(() => spotify(user).play(device, { track: t.uri }))}>Play</button></li>)}</ul>}
        {!!lists.length && <><h3>Your playlists</h3><div className="row actions">{lists.map((p) => <button key={p.uri} onClick={() => command(() => spotify(user).play(device, { playlist: p.uri }))}>▶ {p.name}</button>)}</div></>}
        <button onClick={() => { if (confirm('Disconnect Spotify from JARVIS on this device?')) { disconnect(user); setLinked(false); setFound(null); setLists([]); setDevices([]); setProblem(''); } }}>Disconnect</button>
      </>}
    </section>
  );
}
