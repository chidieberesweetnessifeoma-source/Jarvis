// Spotify control for chat and voice. The browser sends its short-lived Spotify token with each request; it is never stored or logged.
const S = { type: 'STRING' };
export const SPOTIFY_TOOLS = [
  { name: 'spotify_play', description: 'Play music on the user\'s Spotify. With no query it resumes what was paused.', parameters: { type: 'OBJECT', properties: {
    query: { type: 'STRING', description: 'Song, artist, album or playlist name, with the artist if the user said it.' },
    type: { type: 'STRING', enum: ['track', 'artist', 'album', 'playlist', 'my_playlist'], description: 'Default track. my_playlist means one of the user\'s own playlists.' },
    queue: { type: 'BOOLEAN', description: 'True to add a song to the queue instead of playing it now.' }, device: S } } },
  { name: 'spotify_control', description: 'Pause, skip, set volume, shuffle or repeat, or move playback to another device.', parameters: { type: 'OBJECT', properties: {
    command: { type: 'STRING', enum: ['pause', 'next', 'previous', 'volume', 'shuffle', 'repeat', 'device'] },
    value: { type: 'STRING', description: 'volume: 0-100. shuffle: on or off. repeat: off, song or all. device: its name.' } }, required: ['command'] } },
  { name: 'spotify_status', description: 'What is playing on Spotify, which devices are available, and the user\'s playlist names.' },
];

async function call(token, method, path, body) {
  const res = await fetch(`https://api.spotify.com/v1${path}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* some commands answer with plain text */ }
  if (res.ok) return json;
  const reason = json?.error?.reason;
  if (reason === 'NO_ACTIVE_DEVICE' || (res.status === 404 && path.startsWith('/me/player'))) throw new Error('No Spotify device is ready. Ask the user to open the Spotify app and play any song once.');
  if (reason === 'VOLUME_CONTROL_DISALLOW') throw new Error('This device does not let other apps change its volume. Use the device\'s volume buttons.');
  if (res.status === 401) throw new Error('The Spotify sign-in expired. Ask the user to try again, or reconnect in the Media page.');
  if (res.status === 429) throw new Error('Spotify is limiting requests. Wait a minute.');
  throw new Error(`Spotify refused this (${res.status}): ${json?.error?.message ?? 'no reason given'}`);
}
const named = (item) => [item.name, (item.artists ?? []).map((a) => a.name).join(', ')].filter(Boolean).join(' by ');
const devicesOf = async (token) => ((await call(token, 'GET', '/me/player/devices'))?.devices ?? []).filter((d) => d.id && !d.is_restricted);
const myPlaylists = async (token) => ((await call(token, 'GET', '/me/playlists?limit=50'))?.items ?? []).filter(Boolean);
const match = (list, wanted) => { const w = wanted.toLowerCase(); return list.find((x) => x.name.toLowerCase() === w) ?? list.find((x) => x.name.toLowerCase().includes(w)); };

async function pickDevice(token, wanted) {
  const devices = await devicesOf(token);
  const device = wanted ? match(devices, wanted) : devices.find((d) => d.is_active) ?? devices[0];
  if (!device) throw new Error(wanted && devices.length ? `No device called ${wanted}. Available: ${devices.map((d) => d.name).join(', ')}.` : 'No Spotify device is ready. Ask the user to open the Spotify app and play any song once.');
  return device;
}

async function play(token, args) {
  const query = String(args.query ?? '').trim().slice(0, 100);
  const device = await pickDevice(token, args.device ? String(args.device) : '');
  const on = `device_id=${encodeURIComponent(device.id)}`;
  if (!query) { await call(token, 'PUT', `/me/player/play?${on}`); return `resumed on ${device.name}`; }
  const type = ['artist', 'album', 'playlist', 'my_playlist'].includes(args.type) ? args.type : 'track';
  let item;
  if (type === 'my_playlist') item = match(await myPlaylists(token), query);
  else item = (await call(token, 'GET', `/search?${new URLSearchParams({ q: query, type, limit: '5' })}`))?.[`${type}s`]?.items?.find(Boolean);
  if (!item) throw new Error(`Nothing found for "${query}".`);
  if (args.queue) {
    if (type !== 'track') throw new Error('Only single songs can be queued.');
    await call(token, 'POST', `/me/player/queue?uri=${encodeURIComponent(item.uri)}&${on}`);
    return `queued ${named(item)}`;
  }
  await call(token, 'PUT', `/me/player/play?${on}`, type === 'track' ? { uris: [item.uri] } : { context_uri: item.uri });
  return `playing ${named(item)} on ${device.name}`;
}

async function control(token, { command, value }) {
  const v = String(value ?? '').trim().toLowerCase();
  if (command === 'pause') { await call(token, 'PUT', '/me/player/pause'); return 'paused'; }
  if (command === 'next' || command === 'previous') { await call(token, 'POST', `/me/player/${command}`); return `skipped to the ${command} song`; }
  if (command === 'volume') {
    const n = Math.round(Number(v.replace('%', '')));
    if (!v || !(n >= 0 && n <= 100)) throw new Error('Volume must be 0 to 100.');
    await call(token, 'PUT', `/me/player/volume?volume_percent=${n}`); return `volume ${n}%`;
  }
  if (command === 'shuffle') {
    if (v !== 'on' && v !== 'off') throw new Error('Say shuffle on or off.');
    await call(token, 'PUT', `/me/player/shuffle?state=${v === 'on'}`); return `shuffle ${v}`;
  }
  if (command === 'repeat') {
    const state = { off: 'off', song: 'track', all: 'context' }[v];
    if (!state) throw new Error('Repeat can be off, song or all.');
    await call(token, 'PUT', `/me/player/repeat?state=${state}`); return `repeat ${v}`;
  }
  if (command === 'device') {
    if (!v) throw new Error('Which device?');
    const device = await pickDevice(token, v);
    await call(token, 'PUT', '/me/player', { device_ids: [device.id] }); return `moved to ${device.name}`;
  }
  throw new Error('Unknown Spotify command.');
}

export async function runSpotify(token, name, args, ctx) {
  if (!token) return { error: 'Spotify is not connected on this device. The user can connect it on the Media page.' };
  try {
    if (name === 'spotify_status') {
      const [state, devices, playlists] = await Promise.all([call(token, 'GET', '/me/player'), devicesOf(token), myPlaylists(token)]);
      return { playing: Boolean(state?.is_playing), song: state?.item ? named(state.item) : null, devices: devices.map((d) => d.name), playlists: playlists.map((p) => p.name) };
    }
    const result = await (name === 'spotify_play' ? play(token, args) : control(token, args));
    // Tells the app what changed, so voice mode can get out of the music's way.
    if ((name === 'spotify_play' && !args.queue) || ['next', 'previous'].includes(args.command)) ctx.client = { ...ctx.client, music: true, paused: false };
    if (args.command === 'pause') ctx.client = { ...ctx.client, music: false, paused: true };
    ctx.actions.push(`Spotify: ${result}`);
    return { done: true, result };
  } catch (e) { return { error: e.message }; }
}
export const spotifyToken = (req) => { const t = req.headers['x-spotify-token']; return typeof t === 'string' && /^[\w.~+/=-]{1,2048}$/.test(t) ? t : ''; };
