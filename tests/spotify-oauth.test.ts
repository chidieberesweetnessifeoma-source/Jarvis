import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import { createHash } from 'node:crypto';

const mocks = vi.hoisted(() => ({ store: vi.fn(), exchange: vi.fn(), save: vi.fn() }));
vi.mock('../server/chat.js', () => ({ signedIn: async () => ({ user: { id: 'user-a' } }) }));
vi.mock('../server/spotify.js', async (original) => ({
  ...await original() as object, spotifyStore: mocks.store, tokenExchange: mocks.exchange, saveConnection: mocks.save,
}));
// @ts-ignore server JavaScript
import { spotifyRoute, spotifyCallback } from '../server/spotify-routes.js';

let states: any[];
beforeEach(() => {
  for (const [name, value] of Object.entries({
    SPOTIFY_CLIENT_ID: 'client', SPOTIFY_CLIENT_SECRET: 'secret',
    SPOTIFY_REDIRECT_URI: 'https://jarvis.example/api/spotify/callback',
    SPOTIFY_TOKEN_KEY: Buffer.alloc(32, 1).toString('base64'), SUPABASE_SERVICE_ROLE_KEY: 'key',
    VITE_SUPABASE_URL: 'https://example.supabase.co',
  })) vi.stubEnv(name, value);
  states = [];
  mocks.store.mockReturnValue({ from(table: string) {
    if (table !== 'spotify_oauth_states') throw new Error('unexpected table');
    let op = 'select', row: any;
    const filters: ((r: any) => boolean)[] = [];
    const q: any = {
      insert: (r: any) => { op = 'insert'; row = r; return q; },
      delete: () => { op = 'delete'; return q; },
      select: () => q,
      eq: (k: string, v: string) => { filters.push((r) => r[k] === v); return q; },
      gt: (k: string, v: string) => { filters.push((r) => r[k] > v); return q; },
      lt: (k: string, v: string) => { filters.push((r) => r[k] < v); return q; },
      maybeSingle: async () => execute(), then: (resolve: any) => resolve(execute()),
    };
    function execute() {
      if (op === 'insert') { states.push(row); return { data: null, error: null }; }
      const found = states.filter((r) => filters.every((f) => f(r)));
      if (op === 'delete') states = states.filter((r) => !found.includes(r));
      return { data: found[0] ?? null, error: null };
    }
    return q;
  } });
  mocks.exchange.mockResolvedValue({ access_token: 'access', refresh_token: 'refresh', expires_in: 3600 });
});
afterEach(() => { vi.clearAllMocks(); vi.unstubAllEnvs(); });

function response() {
  const r: any = { headers: {}, cookies: {}, code: 200 };
  r.set = (k: any, v: any) => { if (typeof k === 'string') r.headers[k] = v; else Object.assign(r.headers, k); return r; };
  r.status = (n: number) => { r.code = n; return r; };
  r.json = (v: any) => { r.body = v; return r; };
  r.cookie = (k: string, v: string, options: any) => { r.cookies[k] = { v, options }; return r; };
  r.clearCookie = () => r;
  r.redirect = (n: number, url: string) => { r.code = n; r.location = url; return r; };
  return r;
}

test('OAuth state is browser-bound, single-use and never stores the raw state', async () => {
  const start = response();
  await spotifyRoute({ body: { action: 'connect' } }, start);
  const url = new URL(start.body.url), state = url.searchParams.get('state')!;
  expect(url.searchParams.get('scope')).toContain('playlist-read-private');
  expect(url.searchParams.get('redirect_uri')).toBe('https://jarvis.example/api/spotify/callback');
  expect(start.cookies.jarvis_spotify_state.options).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax' });
  expect(states[0].state_hash).toBe(createHash('sha256').update(state).digest('hex'));
  expect(states[0].state_hash).not.toBe(state);
  const req = { query: { state, code: 'code' }, headers: { cookie: 'jarvis_spotify_state=' + state } };
  const wrong = response();
  await spotifyCallback({ ...req, headers: { cookie: '' } }, wrong);
  expect(wrong.location).toContain('spotify=failed');
  expect(mocks.exchange).not.toHaveBeenCalled();
  const good = response();
  await spotifyCallback(req, good);
  expect(good.location).toContain('spotify=connected');
  expect(mocks.save).toHaveBeenCalledWith(expect.anything(), 'user-a', expect.objectContaining({ refresh_token: 'refresh' }));
  const replay = response();
  await spotifyCallback(req, replay);
  expect(replay.location).toContain('spotify=failed');
  expect(mocks.exchange).toHaveBeenCalledTimes(1);
});
