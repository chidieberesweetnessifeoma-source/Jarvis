import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

export class SpotifyError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export const spotifyTools = [{
  name: 'spotify',
  description: 'Control the signed-in user’s Spotify. Play a named track, artist, album or playlist; pause, resume, skip, change volume, or read what is playing. For “my X playlist” use kind playlist. Ask for clarification if results are ambiguous.',
  parameters: { type: 'OBJECT', properties: {
    action: { type: 'STRING', enum: ['play', 'pause', 'resume', 'next', 'previous', 'volume', 'now_playing', 'playlists'] },
    query: { type: 'STRING', description: 'Name of the track, artist, album or playlist to play.' },
    kind: { type: 'STRING', enum: ['track', 'artist', 'album', 'playlist'] },
    percent: { type: 'INTEGER', description: 'Absolute volume from 0 to 100.' },
    direction: { type: 'STRING', enum: ['up', 'down'], description: 'Relative volume change when no percentage is specified.' },
  }, required: ['action'] },
}];

export function spotifyConfig() {
  const { SPOTIFY_CLIENT_ID: id, SPOTIFY_CLIENT_SECRET: secret, SPOTIFY_REDIRECT_URI: redirect,
    SPOTIFY_TOKEN_KEY: key, SUPABASE_SERVICE_ROLE_KEY: serviceKey, VITE_SUPABASE_URL: url } = process.env;
  if (!id || !secret || !redirect || !key || !serviceKey || !url) return null;
  try {
    const uri = new URL(redirect);
    const bytes = Buffer.from(key, 'base64');
    if (bytes.length !== 32 || bytes.toString('base64') !== key ||
      !(uri.protocol === 'https:' || (uri.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(uri.hostname))) ||
      uri.pathname !== '/api/spotify/callback' || uri.search || uri.hash || uri.username || uri.password) return null;
    return { id, secret, redirect: uri.href, key: bytes, serviceKey, url };
  } catch { return null; }
}

export function requireSpotifyConfig() {
  const config = spotifyConfig();
  if (!config) throw new SpotifyError('Spotify is not configured on the server. Check the Spotify setup guide.', 503);
  return config;
}

export function spotifyStore() {
  const c = requireSpotifyConfig();
  return createClient(c.url, c.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

// Authenticate the owner as additional data so ciphertext cannot be moved between accounts.
export function encryptTokens(tokens, userId, key = requireSpotifyConfig().key) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(userId));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(tokens), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((b) => b.toString('base64')).join('.');
}
export function decryptTokens(value, userId, key = requireSpotifyConfig().key) {
  try {
    const parts = value.split('.');
    const decoded = parts.map((s) => Buffer.from(s, 'base64'));
    if (parts.length !== 3 || decoded.some((b, i) => b.toString('base64') !== parts[i])) throw new Error();
    const [iv, tag, data] = decoded;
    if (iv.length !== 12 || tag.length !== 16 || !data.length) throw new Error();
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(userId)); decipher.setAuthTag(tag);
    return JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8'));
  } catch { throw new SpotifyError('Spotify credentials could not be read. Disconnect and reconnect Spotify.', 409); }
}

const dbResult = (r) => {
  if (r.error) throw new SpotifyError('Spotify storage is unavailable. Check the database setup.', 503);
  return r.data;
};
export { dbResult };
const request = async (url, options) => {
  try { return await fetch(url, { ...options, signal: AbortSignal.timeout(8000) }); }
  catch { throw new SpotifyError('Spotify could not be reached. Please try again.', 502); }
};
export async function tokenExchange(params) {
  const c = requireSpotifyConfig();
  const r = await request('https://accounts.spotify.com/api/token', {
    method: 'POST', headers: { authorization: 'Basic ' + Buffer.from(c.id + ':' + c.secret).toString('base64'),
      'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (body.error === 'invalid_grant') throw new SpotifyError('Spotify authorization expired. Connect your account again.', 409);
    throw new SpotifyError('Spotify could not authorize the request. Check the server configuration or try again.', 502);
  }
  if (!body.access_token || !(Number(body.expires_in) > 0)) throw new SpotifyError('Spotify returned an invalid token response.', 502);
  return body;
}

export async function saveConnection(store, userId, token) {
  if (!token.refresh_token) throw new SpotifyError('Spotify did not provide a refresh token. Connect again.', 502);
  const tokens = { access: token.access_token, refresh: token.refresh_token, expires: Date.now() + Number(token.expires_in) * 1000 };
  dbResult(await store.from('spotify_connections').upsert({ user_id: userId, encrypted_tokens: encryptTokens(tokens, userId),
    lease_id: null, lease_until: null, updated_at: new Date().toISOString() }));
}

// A short database lease serializes refreshes across server instances and protects token rotation.
export async function accessToken(store, userId, force = false) {
  for (let attempt = 0; attempt < 45; attempt++) {
    const row = dbResult(await store.from('spotify_connections').select('encrypted_tokens,lease_until').eq('user_id', userId).maybeSingle());
    if (!row) throw new SpotifyError('Connect your Spotify account on the Media page first.', 409);
    const tokens = decryptTokens(row.encrypted_tokens, userId);
    if (!force && tokens.expires > Date.now() + 30_000) return tokens.access;
    const lease = randomUUID(), now = new Date().toISOString();
    const claimed = dbResult(await store.from('spotify_connections').update({ lease_id: lease, lease_until: new Date(Date.now() + 20_000).toISOString() })
      .eq('user_id', userId).or(`lease_until.is.null,lease_until.lt.${now}`).select('user_id').maybeSingle());
    if (!claimed) { await new Promise((resolve) => setTimeout(resolve, 250)); continue; }
    try {
      // Re-read after claiming in case another request refreshed between the first read and the lease.
      const current = dbResult(await store.from('spotify_connections').select('encrypted_tokens').eq('user_id', userId).eq('lease_id', lease).maybeSingle());
      if (!current) throw new SpotifyError('Spotify connection changed. Try again.', 409);
      const old = decryptTokens(current.encrypted_tokens, userId);
      if (!force && old.expires > Date.now() + 30_000) return old.access;
      let fresh;
      try { fresh = await tokenExchange({ grant_type: 'refresh_token', refresh_token: old.refresh }); }
      catch (e) {
        if (e instanceof SpotifyError && e.status === 409)
          dbResult(await store.from('spotify_connections').delete().eq('user_id', userId).eq('lease_id', lease));
        throw e;
      }
      const next = { access: fresh.access_token, refresh: fresh.refresh_token || old.refresh, expires: Date.now() + Number(fresh.expires_in) * 1000 };
      const saved = dbResult(await store.from('spotify_connections').update({ encrypted_tokens: encryptTokens(next, userId),
        updated_at: new Date().toISOString() }).eq('user_id', userId).eq('lease_id', lease).select('user_id').maybeSingle());
      if (!saved) throw new SpotifyError('Spotify connection changed. Try again.', 409);
      return next.access;
    } finally {
      await store.from('spotify_connections').update({ lease_id: null, lease_until: null }).eq('user_id', userId).eq('lease_id', lease);
    }
  }
  throw new SpotifyError('Spotify is refreshing its connection. Please try again.', 503);
}

const kinds = ['track', 'artist', 'album', 'playlist'];
const normalized = (s) => String(s ?? '').normalize('NFKC').toLowerCase().trim();
export function pickPlaylist(items, query) {
  const q = normalized(query);
  const exact = items.filter((p) => normalized(p.name) === q);
  const matches = exact.length ? exact : items.filter((p) => normalized(p.name).includes(q));
  return matches;
}
const brief = (p) => ({ name: p.name, uri: p.uri });
const spotifyLink = (uri) => {
  const match = /^spotify:(track|album|artist|playlist):([A-Za-z0-9]+)$/.exec(uri ?? '');
  return match ? `https://open.spotify.com/${match[1]}/${match[2]}` : null;
};
const trackInfo = (t) => t ? { title: t.name, artists: (t.artists ?? []).map((a) => a.name), album: t.album?.name ?? null, url: spotifyLink(t.uri) } : null;

export async function spotifyAction(userId, args, store = spotifyStore()) {
  if (!userId) throw new SpotifyError('Please sign in.', 401);
  const action = args?.action;
  if (!['play', 'pause', 'resume', 'next', 'previous', 'volume', 'now_playing', 'playlists'].includes(action))
    throw new SpotifyError('Unknown Spotify action.');
  let access = await accessToken(store, userId);
  async function api(path, method = 'GET', body) {
    const send = () => request('https://api.spotify.com/v1' + path, { method,
      headers: { authorization: 'Bearer ' + access, ...(body && { 'content-type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }) });
    let r = await send();
    if (r.status === 401) { access = await accessToken(store, userId, true); r = await send(); }
    if (r.status === 404 && path.startsWith('/me/player')) throw new SpotifyError('No active Spotify device. Open Spotify on a device and start playing, then try again.', 409);
    if (r.status === 403) throw new SpotifyError('Spotify denied this action. Check Premium, device support and app access.', 403);
    if (r.status === 429) throw new SpotifyError('Spotify rate limit reached. Please try again later.', 429);
    if (!r.ok) throw new SpotifyError('Spotify could not complete the request. Please try again.', 502);
    return r.status === 204 ? null : await r.json().catch(() => null);
  }
  async function playlists() {
    const all = [];
    for (let offset = 0; offset < 10000; offset += 50) {
      const page = await api('/me/playlists?' + new URLSearchParams({ limit: '50', offset: String(offset) }));
      all.push(...(page?.items ?? []).filter(Boolean));
      if (!page?.next) break;
    }
    return all;
  }
  if (action === 'playlists') return { playlists: (await playlists()).map(brief) };
  if (action === 'now_playing') {
    const p = await api('/me/player');
    return { playing: !!p?.is_playing, track: trackInfo(p?.item), volume: p?.device?.volume_percent ?? null, device: p?.device?.name ?? null };
  }
  if (action === 'play') {
    const query = String(args.query ?? '').trim().slice(0, 200), kind = args.kind;
    if (!query || !kinds.includes(kind)) throw new SpotifyError('Specify a track, artist, album or playlist name.');
    let item;
    if (kind === 'playlist') {
      const available = await playlists();
      const matches = args.uri ? available.filter((p) => p.uri === args.uri) : pickPlaylist(available, query);
      if (matches.length > 1) return { ambiguous: matches.slice(0, 5).map(brief), error: 'More than one playlist matches. Ask the user to clarify.' };
      item = matches[0];
    } else {
      const result = await api('/search?' + new URLSearchParams({ q: query, type: kind, limit: '5' }));
      const matches = result?.[kind + 's']?.items ?? [];
      item = matches.find((m) => normalized(m.name) === normalized(query)) ?? matches[0];
    }
    if (!item?.uri || !new RegExp('^spotify:' + kind + ':[A-Za-z0-9]+$').test(item.uri)) throw new SpotifyError('No matching Spotify result was found.');
    await api('/me/player/play', 'PUT', kind === 'track' ? { uris: [item.uri] } : { context_uri: item.uri });
    return { saved: true, action, name: item.name, kind };
  }
  if (action === 'volume') {
    let percent = args.percent;
    if (percent === undefined && ['up', 'down'].includes(args.direction)) {
      const p = await api('/me/player');
      if (!Number.isFinite(p?.device?.volume_percent)) throw new SpotifyError('Open Spotify on a device that supports volume control.', 409);
      percent = p.device.volume_percent + (args.direction === 'up' ? 10 : -10);
      percent = Math.max(0, Math.min(100, percent));
    }
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) throw new SpotifyError('Volume must be an integer from 0 to 100.');
    await api('/me/player/volume?' + new URLSearchParams({ volume_percent: String(percent) }), 'PUT');
    return { saved: true, action, percent };
  }
  const paths = { pause: '/pause', resume: '/play', next: '/next', previous: '/previous' };
  await api('/me/player' + paths[action], ['next', 'previous'].includes(action) ? 'POST' : 'PUT');
  return { saved: true, action };
}

export async function spotifyTool(userId, args, actions, displays = [], store) {
  try {
    const result = await spotifyAction(userId, args, store);
    if (result.error) return { error: result.error };
    // Spotify content stays in the application and never enters Gemini tool responses or chat history.
    if (args.action === 'now_playing') {
      const t = result.track;
      displays.push({ text: t ? `${t.title} — ${t.artists.join(', ')} · ${t.album ?? 'Unknown album'}` : 'No track is currently playing.', url: t?.url });
      return { shown: true };
    }
    if (args.action === 'playlists') {
      displays.push(...result.playlists.map((p) => ({ text: p.name, url: spotifyLink(p.uri) })));
      return { shown: true };
    }
    if (result.saved) {
      actions.push(`Spotify: ${result.action}`);
      return { saved: true, action: result.action };
    }
    return { error: 'Spotify could not complete the request.' };
  } catch (e) {
    return { error: e instanceof SpotifyError ? e.message : 'Spotify could not complete the request. Please try again.' };
  }
}
