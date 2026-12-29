import { type FormEvent, useState } from 'react';
import { useSettings } from '../lib/settings';
import SpotifyPlayer from '../components/SpotifyPlayer';

type Link = { title: string; url: string; playlist: string };
export const safeLink = (url: string) => /^(https:\/\/|spotify:|music:)/i.test(url);

export default function Media({ user, notice }: { user: string; notice: string }) {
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
      <SpotifyPlayer user={user} notice={notice} clientId={settings.spotifyClientId ?? ''} saveClientId={(id) => save({ spotifyClientId: id })} />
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
      <section className="card"><h2>Media shortcuts</h2>
        <a className="button" href="#/automation">Create a music shortcut in the Automation Centre</a>
      </section>
    </>
  );
}
