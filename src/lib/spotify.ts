// Spotify sign-in with PKCE: it runs on this device and needs no client secret.
const AUTH = 'https://accounts.spotify.com';
const API = 'https://api.spotify.com/v1';
const PENDING = 'jarvis:spotify-pending';
const SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing playlist-read-private';
export const CALLBACK = '/spotify-callback';

type Saved = { clientId: string; access: string; refresh: string; expires: number };
const key = (user: string) => `jarvis:spotify:${user}`;
const read = (k: string) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
export const connected = (user: string) => Boolean(read(key(user))?.refresh);
export const disconnect = (user: string) => { localStorage.removeItem(key(user)); localStorage.removeItem(PENDING); };
export const validClientId = (id: string) => /^[0-9a-f]{32}$/i.test(id);

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(48)));

export async function authorizeUrl(clientId: string, user: string, origin: string) {
  const verifier = random(), state = random();
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  localStorage.setItem(PENDING, JSON.stringify({ clientId, user, verifier, state }));
  return `${AUTH}/authorize?${new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: origin + CALLBACK, scope: SCOPES, state, code_challenge_method: 'S256', code_challenge: challenge })}`;
}

async function token(body: Record<string, string>) {
  const res = await fetch(`${AUTH}/api/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) })
    .catch(() => { throw new Error('Could not reach Spotify. Check your internet.'); });
  return { ok: res.ok, json: await res.json().catch(() => ({})) as any };
}
const store = (user: string, clientId: string, j: any, oldRefresh = '') =>
  localStorage.setItem(key(user), JSON.stringify({ clientId, access: j.access_token, refresh: j.refresh_token ?? oldRefresh, expires: Date.now() + j.expires_in * 1000 }));

/** Completes sign-in when Spotify sends the user back. Returns the message to show. */
export async function finishConnect(search: string, user: string, origin: string) {
  const q = new URLSearchParams(search), pending = read(PENDING);
  if (!pending || pending.user !== user || q.get('state') !== pending.state) return 'Spotify was not connected: the sign-in did not start in this app. Open JARVIS and press Connect again.';
  localStorage.removeItem(PENDING);
  const code = q.get('code');
  if (!code) return q.get('error') === 'access_denied' ? 'Spotify was not connected: you chose Cancel.' : `Spotify was not connected: ${q.get('error') ?? 'no code came back'}.`;
  try {
    const { ok, json } = await token({ grant_type: 'authorization_code', code, redirect_uri: origin + CALLBACK, client_id: pending.clientId, code_verifier: pending.verifier });
    if (!ok) return `Spotify was not connected: ${json.error_description ?? json.error ?? 'sign-in was refused'}.`;
    store(user, pending.clientId, json);
    return 'Spotify connected.';
  } catch (e) { return `Spotify was not connected: ${(e as Error).message}`; }
}

// One refresh at a time: Spotify may replace the refresh token on each use.
let refreshing: Promise<string> | null = null;
async function accessToken(user: string, force = false): Promise<string> {
  const saved: Saved | null = read(key(user));
  if (!saved?.refresh) throw new Error('Spotify is not connected.');
  if (!force && saved.expires > Date.now() + 60_000) return saved.access;
  refreshing ??= (async () => {
    const { ok, json } = await token({ grant_type: 'refresh_token', refresh_token: saved.refresh, client_id: saved.clientId });
    if (!ok) {
      if (json.error === 'invalid_grant') { disconnect(user); throw new Error('Your Spotify sign-in has expired. Connect again.'); }
      throw new Error('Spotify did not renew the sign-in. Try again shortly.');
    }
    store(user, saved.clientId, json, saved.refresh);
    return json.access_token as string;
  })().finally(() => { refreshing = null; });
  return refreshing;
}

async function call(user: string, method: string, path: string, body?: unknown, retried = false): Promise<any> {
  const bearer = await accessToken(user, retried);
  const res = await fetch(API + path, { method, headers: { Authorization: `Bearer ${bearer}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
    .catch(() => { throw new Error('Could not reach Spotify. Check your internet.'); });
  if (res.status === 401 && !retried) return call(user, method, path, body, true);
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* some commands answer with plain text */ }
  if (res.ok) return json;
  const reason = json?.error?.reason, message = json?.error?.message ?? text.slice(0, 200);
  if (reason === 'NO_ACTIVE_DEVICE' || (res.status === 404 && path.startsWith('/me/player'))) throw new Error('No active Spotify device. Open the Spotify app, play any song once, then come back.');
  if (reason === 'PREMIUM_REQUIRED') throw new Error('Spotify needs a Premium account for this.');
  if (res.status === 429) throw new Error('Spotify is limiting requests. Wait a minute and try again.');
  throw new Error(`Spotify refused this (${res.status}): ${message || 'no reason given'}`);
}

export type Track = { uri: string; title: string; by: string; art: string };
export type Device = { id: string; name: string; active: boolean };
const track = (t: any): Track => ({ uri: t.uri, title: t.name, by: (t.artists ?? []).map((a: any) => a.name).join(', ') || t.show?.name || '', art: (t.album?.images ?? t.images ?? []).at(-1)?.url ?? '' });
const on = (device?: string) => (device ? `?device_id=${encodeURIComponent(device)}` : '');

export const spotify = (user: string) => ({
  async state(): Promise<{ playing: boolean; track: Track | null }> {
    const s = await call(user, 'GET', '/me/player');
    return { playing: Boolean(s?.is_playing), track: s?.item ? track(s.item) : null };
  },
  async devices(): Promise<Device[]> {
    const d = await call(user, 'GET', '/me/player/devices');
    return (d?.devices ?? []).filter((x: any) => x.id && !x.is_restricted).map((x: any) => ({ id: x.id, name: x.name, active: x.is_active }));
  },
  play: (device?: string, what?: { track?: string; playlist?: string }) =>
    call(user, 'PUT', `/me/player/play${on(device)}`, what?.track ? { uris: [what.track] } : what?.playlist ? { context_uri: what.playlist } : undefined),
  pause: (device?: string) => call(user, 'PUT', `/me/player/pause${on(device)}`),
  next: (device?: string) => call(user, 'POST', `/me/player/next${on(device)}`),
  previous: (device?: string) => call(user, 'POST', `/me/player/previous${on(device)}`),
  transfer: (device: string) => call(user, 'PUT', '/me/player', { device_ids: [device] }),
  async search(q: string): Promise<Track[]> {
    const r = await call(user, 'GET', `/search?${new URLSearchParams({ q, type: 'track', limit: '10' })}`);
    return (r?.tracks?.items ?? []).filter(Boolean).map(track);
  },
  async playlists(): Promise<{ uri: string; name: string }[]> {
    const r = await call(user, 'GET', '/me/playlists?limit=50');
    return (r?.items ?? []).filter(Boolean).map((p: any) => ({ uri: p.uri, name: p.name }));
  },
});

/** Lets JARVIS chat and voice control Spotify: empty when not connected. */
export async function spotifyHeader(user: string): Promise<Record<string, string>> {
  if (!connected(user)) return {};
  try { return { 'x-spotify-token': await accessToken(user) }; } catch { return {}; }
}

export type MusicChange = { music?: boolean; paused?: boolean };
export type Held = { device?: string } | null;

/** Pauses music before the microphone opens. Returns what to resume, or null if nothing was playing. */
export async function holdMusic(user: string): Promise<Held> {
  if (!connected(user)) return null;
  try {
    const s = await call(user, 'GET', '/me/player');
    if (!s?.is_playing) return null;
    await call(user, 'PUT', '/me/player/pause');
    return { device: s.device?.id };
  } catch { return null; }
}
/** After voice ends: starts the music again if it was held, or if JARVIS was asked to play something. */
export async function releaseMusic(user: string, held: Held, change: MusicChange, stillWanted = () => true) {
  if (change.paused || (!held && !change.music) || !connected(user)) return true;
  try {
    await new Promise((done) => setTimeout(done, 1200)); // iPad needs a moment after the microphone closes
    const s = await call(user, 'GET', '/me/player');
    if (!s?.is_playing && stillWanted()) await spotify(user).play(s?.device?.id ?? held?.device);
    return true;
  } catch { return false; }
}
