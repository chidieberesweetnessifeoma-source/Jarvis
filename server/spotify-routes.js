import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { signedIn } from './chat.js';
import { SpotifyError, requireSpotifyConfig, spotifyStore, dbResult, saveConnection, tokenExchange, spotifyAction } from './spotify.js';

const COOKIE = 'jarvis_spotify_state';
const SCOPES = ['user-read-playback-state', 'user-modify-playback-state', 'playlist-read-private', 'playlist-read-collaborative'];
const hash = (s) => createHash('sha256').update(s).digest('hex');
const cookieOptions = () => ({ httpOnly: true, secure: requireSpotifyConfig().redirect.startsWith('https:'),
  sameSite: 'lax', path: '/api/spotify/callback' });
const readCookie = (req) => String(req.headers.cookie ?? '').split(';').map((s) => s.trim())
  .find((s) => s.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1) ?? '';
const equal = (a, b) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const fail = (res, e) => res.status(e instanceof SpotifyError ? e.status : 500)
  .json({ error: e instanceof SpotifyError ? e.message : 'Spotify could not complete the request. Please try again.' });

export async function spotifyRoute(req, res) {
  res.set('cache-control', 'no-store');
  try {
    const who = await signedIn(req, res, false);
    if (!who) return;
    const { action } = req.body ?? {};
    if (action === 'status' && !requireConfigured()) return res.json({ configured: false, connected: false });
    const config = requireSpotifyConfig(), store = spotifyStore(), userId = who.user.id;
    if (action === 'status') {
      const row = dbResult(await store.from('spotify_connections').select('user_id').eq('user_id', userId).maybeSingle());
      return res.json({ configured: true, connected: !!row });
    }
    if (action === 'connect') {
      const state = randomBytes(32).toString('base64url');
      dbResult(await store.from('spotify_oauth_states').delete().lt('expires_at', new Date().toISOString()));
      dbResult(await store.from('spotify_oauth_states').delete().eq('user_id', userId));
      dbResult(await store.from('spotify_oauth_states').insert({ state_hash: hash(state), user_id: userId,
        expires_at: new Date(Date.now() + 10 * 60_000).toISOString() }));
      res.cookie(COOKIE, state, { ...cookieOptions(), maxAge: 10 * 60_000 });
      const url = new URL('https://accounts.spotify.com/authorize');
      url.search = new URLSearchParams({ response_type: 'code', client_id: config.id,
        redirect_uri: config.redirect, scope: SCOPES.join(' '), state }).toString();
      return res.json({ url: url.href });
    }
    if (action === 'disconnect') {
      dbResult(await store.from('spotify_connections').delete().eq('user_id', userId));
      dbResult(await store.from('spotify_oauth_states').delete().eq('user_id', userId));
      res.clearCookie(COOKIE, cookieOptions());
      return res.json({ disconnected: true });
    }
    return res.json(await spotifyAction(userId, req.body, store));
  } catch (e) { return fail(res, e); }
}

function requireConfigured() {
  try { requireSpotifyConfig(); return true; } catch { return false; }
}

export async function spotifyCallback(req, res) {
  res.set({ 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
  let origin;
  try { origin = new URL(requireSpotifyConfig().redirect).origin; }
  catch { return res.status(503).send('Spotify is not configured.'); }
  const finish = (result) => {
    res.clearCookie(COOKIE, cookieOptions());
    return res.redirect(303, `${origin}/?spotify=${result}#/media`);
  };
  try {
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    if (!/^[A-Za-z0-9_-]{43}$/.test(state) || !equal(state, readCookie(req))) return finish('failed');
    const store = spotifyStore();
    // Deleting and returning the state makes it single-use, even across instances.
    const pending = dbResult(await store.from('spotify_oauth_states').delete().eq('state_hash', hash(state))
      .gt('expires_at', new Date().toISOString()).select('user_id').maybeSingle());
    if (!pending || req.query.error || typeof req.query.code !== 'string' || !req.query.code) return finish('failed');
    const token = await tokenExchange({ grant_type: 'authorization_code', code: req.query.code, redirect_uri: requireSpotifyConfig().redirect });
    await saveConnection(store, pending.user_id, token);
    return finish('connected');
  } catch { return finish('failed'); }
}
