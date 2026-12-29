import { beforeEach, expect, test, vi } from 'vitest';
import { authorizeUrl, connected, finishConnect, spotify, validClientId } from '../src/lib/spotify';

const memory = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => memory.set(k, v), removeItem: (k: string) => memory.delete(k) });
const reply = (body: unknown, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status });
const net = vi.fn();
vi.stubGlobal('fetch', net);
beforeEach(() => { memory.clear(); net.mockReset(); });

const id = 'a'.repeat(32), origin = 'https://x.app';
async function signIn(expires_in = 3600) {
  const url = new URL(await authorizeUrl(id, 'u1', origin));
  net.mockResolvedValueOnce(reply({ access_token: 'A1', refresh_token: 'R1', expires_in }));
  return { url, message: await finishConnect(`?code=C&state=${url.searchParams.get('state')}`, 'u1', origin) };
}

test('sign-in uses PKCE and never a secret', async () => {
  const { url, message } = await signIn();
  expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  expect(url.searchParams.get('redirect_uri')).toBe('https://x.app/spotify-callback');
  expect(message).toBe('Spotify connected.');
  expect(String(net.mock.calls[0][1].body)).toContain('code_verifier=');
  expect(String(net.mock.calls[0][1].body)).not.toContain('secret');
  expect(connected('u1')).toBe(true);
  expect(connected('u2')).toBe(false);
  expect(validClientId(id)).toBe(true);
  expect(validClientId('sb_secret_x')).toBe(false);
});
test('a wrong state or cancel connects nothing', async () => {
  const url = new URL(await authorizeUrl(id, 'u1', origin));
  expect(await finishConnect('?code=C&state=bad', 'u1', origin)).toContain('not connected');
  expect(await finishConnect(`?error=access_denied&state=${url.searchParams.get('state')}`, 'u1', origin)).toContain('Cancel');
  expect(net).not.toHaveBeenCalled();
});
test('an old token is renewed once and the new refresh token kept', async () => {
  await signIn(0);
  net.mockResolvedValueOnce(reply({ access_token: 'A2', refresh_token: 'R2', expires_in: 3600 }));
  net.mockImplementation(async () => reply({ devices: [] }));
  await Promise.all([spotify('u1').devices(), spotify('u1').devices()]);
  expect(net.mock.calls.filter((c) => String(c[1].body).includes('grant_type=refresh_token'))).toHaveLength(1);
  expect(memory.get('jarvis:spotify:u1')).toContain('R2');
});
test('an expired sign-in disconnects', async () => {
  await signIn(0);
  net.mockResolvedValueOnce(reply({ error: 'invalid_grant' }, 400));
  await expect(spotify('u1').devices()).rejects.toThrow('Connect again');
  expect(connected('u1')).toBe(false);
});
test('commands send the right request and explain failures', async () => {
  await signIn();
  net.mockResolvedValueOnce(reply(null, 204));
  await spotify('u1').play('d 1', { track: 'spotify:track:1' });
  expect(net.mock.calls[1][0]).toBe('https://api.spotify.com/v1/me/player/play?device_id=d%201');
  expect(net.mock.calls[1][1].body).toBe('{"uris":["spotify:track:1"]}');
  net.mockResolvedValueOnce(reply({ error: { reason: 'NO_ACTIVE_DEVICE' } }, 404));
  await expect(spotify('u1').next()).rejects.toThrow('No active Spotify device');
});
