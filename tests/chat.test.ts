import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
// @ts-ignore plain JavaScript server
import app from '../server/app.js';

const real = globalThis.fetch;
let server: any, base: string, gemini: any[], sent: any[], writes: string[];
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
const say = (part: object) => ({ candidates: [{ content: { role: 'model', parts: [part] } }] });

beforeAll(async () => {
  Object.assign(process.env, { GEMINI_API_KEY: 'test', VITE_SUPABASE_URL: 'https://db.test', VITE_SUPABASE_PUBLISHABLE_KEY: 'pk' });
  // Stands in for both Supabase and Gemini.
  globalThis.fetch = (async (input: any, init: any = {}) => {
    const url = String(input?.url ?? input);
    if (url.startsWith(base)) return real(input, init);
    if (url.includes('generativelanguage')) { sent.push(JSON.parse(init.body)); const r = gemini.shift(); return r.status ? json({}, r.status) : json(r); }
    if (url.includes('/auth/v1/user')) return json({ id: 'u1', user_metadata: {} });
    if (url.includes('/storage/v1/object')) return new Response('Contract law notes');
    if (url.includes('/rest/v1/uploaded_files')) return json([{ name: 'n.txt', storage_path: 'u1/n.txt', mime_type: url.includes('doc1') ? 'application/msword' : 'text/plain', size_bytes: 9 }]);
    if (init.method === 'POST') writes.push(url.split('/rest/v1/')[1].split('?')[0]);
    if (url.includes('/conversations')) return json({ id: 'c1' }, 201);
    return init.method === 'POST' ? new Response(null, { status: 201 }) : json([]);
  }) as typeof fetch;
  await new Promise<void>((done) => { server = app.listen(0, done); });
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => { globalThis.fetch = real; server.close(); });
beforeEach(() => { gemini = []; sent = []; writes = []; });

const post = (body: object, auth = 'Bearer t') => fetch(`${base}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: auth }, body: JSON.stringify(body) });

test('signed-out requests never reach Gemini', async () => {
  expect((await post({ message: 'hi' }, '')).status).toBe(401);
  expect(sent).toHaveLength(0);
});
test('a tool call saves a task, returns the signature, and stores the chat', async () => {
  gemini = [say({ functionCall: { name: 'add_task', args: { title: 'Read' }, id: 'f1' }, thoughtSignature: 'sig' }), say({ text: 'Saved.' })];
  const body: any = await (await post({ message: 'add reading' })).json();
  expect(body).toEqual({ conversationId: 'c1', reply: 'Saved.', actions: ['Task saved: Read'] });
  expect(sent[1].contents.at(-2).parts[0].thoughtSignature).toBe('sig');
  expect(writes).toEqual(['tasks', 'conversations', 'messages', 'messages']);
});
test('a failure after a save still reports the save', async () => {
  gemini = [say({ functionCall: { name: 'add_task', args: { title: 'Read' } } }), { status: 429 }];
  const res = await post({ message: 'add reading' });
  expect(res.status).toBe(429);
  expect((await res.json() as any).actions).toEqual(['Task saved: Read']);
});

test('voice token locks the setup and never exposes the API key', async () => {
  gemini = [{ name: 'auth_tokens/abc' }];
  const headers = { 'content-type': 'application/json', authorization: 'Bearer t' };
  const res = await fetch(`${base}/api/voice-token`, { method: 'POST', headers, body: '{}' });
  const text = await res.text();
  expect(JSON.parse(text)).toEqual({ token: 'auth_tokens/abc', model: 'models/gemini-4-live' });
  expect(sent[0].uses).toBe(1);
  expect(sent[0].bidiGenerateContentSetup.tools[0].functionDeclarations.every((f: any) => f.behavior === 'NON_BLOCKING')).toBe(true);
  expect((await fetch(`${base}/api/voice-token`, { method: 'POST' })).status).toBe(401);
});
test('voice tool calls run as the signed-in user', async () => {
  const res = await fetch(`${base}/api/tool`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: JSON.stringify({ name: 'add_task', args: { title: 'Call' } }) });
  expect((await res.json() as any).actions).toEqual(['Task saved: Call']);
});

test('file study reads the stored file and refuses types it cannot read', async () => {
  const study = (id: string) => fetch(`${base}/api/file-study`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: JSON.stringify({ id, task: 'summary' }) });
  gemini = [say({ text: 'Short summary.' })];
  expect(await (await study('f1')).json()).toEqual({ text: 'Short summary.' });
  expect(sent[0].contents[0].parts[0].text).toBe('Contract law notes');
  expect(sent[0].tools).toBeUndefined();
  expect((await study('doc1')).status).toBe(415);
});

test('chat tools refuse Spotify when the browser sent no token', async () => {
  const res = await fetch(`${base}/api/tool`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: JSON.stringify({ name: 'spotify_status' }) });
  expect((await res.json()).response.error).toContain('not connected');
});
