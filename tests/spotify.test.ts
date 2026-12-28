import { afterEach, beforeEach, expect, test, vi } from 'vitest';
// @ts-ignore server JavaScript
import { accessToken, decryptTokens, encryptTokens, pickPlaylist, spotifyAction, spotifyTool, spotifyConfig } from '../server/spotify.js';
// @ts-ignore server JavaScript
import { TOOLS, runTool, systemPrompt } from '../server/chat.js';

const key = Buffer.alloc(32, 7);
const user = 'user-a';
beforeEach(() => {
  for (const [name, value] of Object.entries({
    SPOTIFY_CLIENT_ID: 'client', SPOTIFY_CLIENT_SECRET: 'secret',
    SPOTIFY_REDIRECT_URI: 'https://jarvis.example/api/spotify/callback',
    SPOTIFY_TOKEN_KEY: key.toString('base64'), SUPABASE_SERVICE_ROLE_KEY: 'server-key',
    VITE_SUPABASE_URL: 'https://example.supabase.co',
  })) vi.stubEnv(name, value);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

function store(expired = false) {
  let row: any = { user_id: user, encrypted_tokens: encryptTokens({
    access: 'access', refresh: 'refresh', expires: Date.now() + (expired ? -1000 : 3600000),
  }, user, key), lease_id: null, lease_until: null };
  const db = { from(table: string) {
    expect(table).toBe('spotify_connections');
    let op = 'select', values: any;
    const filters: ((r: any) => boolean)[] = [];
    const q: any = {
      select: () => q,
      eq: (k: string, v: string) => { filters.push((r) => r[k] === v); return q; },
      or: () => { filters.push((r) => !r.lease_until || r.lease_until < new Date().toISOString()); return q; },
      update: (v: any) => { op = 'update'; values = v; return q; },
      delete: () => { op = 'delete'; return q; },
      maybeSingle: async () => execute(),
      then: (resolve: any) => resolve(execute()),
    };
    function execute() {
      if (!row || !filters.every((f) => f(row))) return { data: null, error: null };
      if (op === 'update') Object.assign(row, values);
      if (op === 'delete') row = null;
      return { data: row ? { ...row } : null, error: null };
    }
    return q;
  } };
  return { db, row: () => row };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const empty = () => new Response(null, { status: 204 });

test('tokens use authenticated encryption bound to the owner', () => {
  const encrypted = encryptTokens({ refresh: 'private' }, user, key);
  expect(encrypted).not.toContain('private');
  expect(decryptTokens(encrypted, user, key)).toEqual({ refresh: 'private' });
  expect(() => decryptTokens(encrypted, 'user-b', key)).toThrow();
  expect(() => decryptTokens(encrypted + 'x', user, key)).toThrow();
});

test('configuration rejects insecure or malformed redirect URIs', () => {
  vi.stubEnv('SPOTIFY_REDIRECT_URI', 'http://localhost:5173/api/spotify/callback');
  expect(spotifyConfig()).toBeNull();
  vi.stubEnv('SPOTIFY_REDIRECT_URI', 'http://127.0.0.1:5173/api/spotify/callback');
  expect(spotifyConfig()).not.toBeNull();
  vi.stubEnv('SPOTIFY_TOKEN_KEY', 'bad');
  expect(spotifyConfig()).toBeNull();
});

test('expired tokens refresh and rotated credentials are encrypted', async () => {
  const s = store(true);
  const fetcher = vi.fn(async (_url: string, init: any) => {
    expect(init.body.get('refresh_token')).toBe('refresh');
    expect(init.headers.authorization).toMatch(/^Basic /);
    return json({ access_token: 'new-access', refresh_token: 'rotated', expires_in: 3600 });
  });
  vi.stubGlobal('fetch', fetcher);
  expect(await accessToken(s.db, user)).toBe('new-access');
  expect(decryptTokens(s.row().encrypted_tokens, user, key).refresh).toBe('rotated');
  expect(s.row().lease_id).toBeNull();
  expect(await accessToken(s.db, user)).toBe('new-access');
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test('revoked refresh credentials are removed', async () => {
  const s = store(true);
  vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'invalid_grant' }, 400)));
  await expect(accessToken(s.db, user)).rejects.toThrow(/Connect your account again/);
  expect(s.row()).toBeNull();
});

test('play searches the catalog and sends the correct context or track URI', async () => {
  const s = store();
  const calls: any[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => {
    calls.push([url, init]);
    if (url.includes('/search?')) return json({ artists: { items: [{ name: 'Asake', uri: 'spotify:artist:abc' }] } });
    return empty();
  }));
  expect(await spotifyAction(user, { action: 'play', kind: 'artist', query: 'Asake' }, s.db)).toMatchObject({ saved: true, name: 'Asake' });
  expect(JSON.parse(calls[1][1].body)).toEqual({ context_uri: 'spotify:artist:abc' });
  expect(calls[1][1].method).toBe('PUT');
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => {
    if (url.includes('/search?')) return json({ tracks: { items: [{ name: 'Song', uri: 'spotify:track:xyz' }] } });
    expect(JSON.parse(init.body)).toEqual({ uris: ['spotify:track:xyz'] });
    return empty();
  }));
  expect(await spotifyAction(user, { action: 'play', kind: 'track', query: 'Song' }, s.db)).toMatchObject({ saved: true });
});

test('private playlist matching handles pages and ambiguity', async () => {
  const s = store();
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    calls.push(url);
    if (url.includes('offset=0')) return json({ items: [{ name: 'Study', uri: 'spotify:playlist:a', public: false }], next: 'next' });
    if (url.includes('offset=50')) return json({ items: [{ name: 'Study', uri: 'spotify:playlist:b' }], next: null });
    return empty();
  }));
  const r = await spotifyAction(user, { action: 'play', kind: 'playlist', query: 'Study' }, s.db);
  expect(r.ambiguous).toHaveLength(2);
  expect(calls).toHaveLength(2);
  expect(pickPlaylist([{ name: 'Study' }, { name: 'Study Beats' }], 'study')).toHaveLength(1);
  expect(await spotifyAction(user, { action: 'play', kind: 'playlist', query: 'Study', uri: 'spotify:playlist:a' }, s.db)).toMatchObject({ saved: true });
  expect(calls.at(-1)).toContain('/me/player/play');
});

test('volume, now playing and missing devices are handled safely', async () => {
  const s = store();
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    calls.push(url);
    return url.endsWith('/me/player') ? json({ is_playing: true, device: { volume_percent: 5, name: 'Phone' },
      item: { name: 'Song', artists: [{ name: 'Artist' }], album: { name: 'Album' } } }) : empty();
  }));
  expect(await spotifyAction(user, { action: 'now_playing' }, s.db)).toMatchObject({ track: { title: 'Song', artists: ['Artist'], album: 'Album' } });
  expect(await spotifyAction(user, { action: 'volume', direction: 'down' }, s.db)).toMatchObject({ percent: 0 });
  expect(calls.at(-1)).toContain('volume_percent=0');
  vi.stubGlobal('fetch', vi.fn(async () => json({}, 404)));
  await expect(spotifyAction(user, { action: 'next' }, s.db)).rejects.toThrow(/No active Spotify device/);
  await expect(spotifyAction(user, { action: 'volume', percent: 101 }, s.db)).rejects.toThrow(/Volume/);
});

test('shared Chat and Voice declaration dispatches without exposing credentials', async () => {
  expect(TOOLS.some((t: any) => t.name === 'spotify')).toBe(true);
  expect(systemPrompt({ offset: '+00:00', memories: [] })).toContain('spotify tool');
  const actions: string[] = [];
  expect(await spotifyTool(undefined, { action: 'pause' }, actions)).toHaveProperty('error');
  expect(await runTool({}, 'spotify', { action: 'pause' }, { actions })).toHaveProperty('error');
  expect(actions).toEqual([]);
});

test('Spotify metadata stays in local displays and outside model tool responses', async () => {
  const s = store(), actions: string[] = [], displays: any[] = [];
  vi.stubGlobal('fetch', vi.fn(async () => json({ is_playing: true, item: {
    name: 'Private title', uri: 'spotify:track:abc', artists: [{ name: 'Artist' }], album: { name: 'Album' },
  } })));
  const result = await spotifyTool(user, { action: 'now_playing' }, actions, displays, s.db);
  expect(result).toEqual({ shown: true });
  expect(displays[0]).toEqual({ text: 'Private title — Artist · Album', url: 'https://open.spotify.com/track/abc' });
  expect(actions).toEqual([]);
  vi.stubGlobal('fetch', vi.fn(async () => json({ items: [{ name: 'Private playlist', uri: 'spotify:playlist:abc' }], next: null })));
  expect(await spotifyTool(user, { action: 'playlists' }, actions, displays, s.db)).toEqual({ shown: true });
  expect(displays[1].text).toBe('Private playlist');
});
