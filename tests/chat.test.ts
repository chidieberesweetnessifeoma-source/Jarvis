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
    if (url.includes('/rest/v1/uploaded_files')) return json([{ name: url.includes('doc1') ? 'old.doc' : 'n.txt', storage_path: 'u1/n.txt', mime_type: url.includes('doc1') ? 'application/msword' : 'text/plain', size_bytes: 9 }]);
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

const tool = (body: object) => fetch(`${base}/api/tool`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: JSON.stringify(body) }).then((r) => r.json());
const gen = (body: object) => fetch(`${base}/api/generate`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: JSON.stringify(body) });

test('revision tools save, brief and start a study timer', async () => {
  expect((await tool({ name: 'add_flashcards', args: { deck: 'Tort', cards: [{ front: 'q', back: 'a' }] } })).response).toEqual({ saved: true });
  expect(writes).toContain('flashcards');
  expect((await tool({ name: 'get_briefing', offset: 60 })).response.briefing).toContain('No classes');
  const start = await tool({ name: 'start_studying', args: { minutes: 50 } });
  expect(start.client).toEqual({ study: { minutes: 50, goal: '' } });
});
test('drafts come back for checking and nothing is saved', async () => {
  gemini = [say({ text: '```json\n[{"front":"q","back":"a"},{"front":""}]\n```' })];
  expect(await (await gen({ kind: 'flashcards', topic: 'Offer' })).json()).toEqual({ cards: [{ front: 'q', back: 'a' }] });
  expect(sent[0].generationConfig).toEqual({ responseMimeType: 'application/json' });
  gemini = [say({ text: '{"name":"X v Y","facts":"f"}' })];
  expect((await (await gen({ kind: 'case', text: 'judgment' })).json()).brief).toMatchObject({ name: 'X v Y', facts: 'f', holding: '' });
  gemini = [say({ text: 'NO TEXT' })];
  expect((await gen({ kind: 'photo', mime: 'image/jpeg', image: 'A'.repeat(200) })).status).toBe(422);
  expect((await gen({ kind: 'photo', mime: 'image/svg+xml', image: 'x' })).status).toBe(400);
  expect((await gen({ kind: 'case' })).status).toBe(400);
  expect(writes).toEqual([]);
});

test('asking about a file answers directly, with no further model round', async () => {
  gemini = [say({ functionCall: { name: 'ask_file', args: { id: 'f1', question: 'What is this?' } } }), say({ text: 'SECRET from file.' }), say({ text: 'Done.' })];
  const body: any = await (await post({ message: 'what is in my file' })).json();
  expect(body.reply).toBe('From your file or the web:\nSECRET from file.\n\nDone.');
  expect(sent[1].tools).toBeUndefined(); // the model that reads the file can do nothing
  expect(JSON.stringify(sent[2])).not.toContain('SECRET'); // the model that can act never sees it
  gemini = [say({ text: 'SECRET' })];
  const voice: any = await tool({ name: 'ask_file', args: { id: 'f1', question: 'q' } });
  expect(voice.client.answer).toContain('SECRET');
  expect(JSON.stringify(voice.response)).not.toContain('SECRET');
});

test('web research returns sources, and says when it is not set up', async () => {
  delete process.env.TAVILY_API_KEY;
  expect((await tool({ name: 'web_research', args: { query: 'news' } })).response.error).toContain('TAVILY_API_KEY');
  process.env.TAVILY_API_KEY = 'tv';
  const base = globalThis.fetch;
  globalThis.fetch = (async (input: any, init: any) => String(input?.url ?? input).includes('tavily')
    ? json({ results: [{ title: 'A', url: 'https://a.test/x', content: 'c' }, { title: 'bad', url: 'javascript:alert(1)', content: 'c' }] })
    : base(input, init)) as typeof fetch;
  gemini = [say({ functionCall: { name: 'web_research', args: { query: 'news' } } }), say({ text: 'Something happened [1].' }), { status: 429 }];
  const body: any = await (await post({ message: 'search the web' })).json();
  expect(body.reply).toBe('From your file or the web:\nSomething happened [1].\n\nSources:\n[1] A\nhttps://a.test/x');
  globalThis.fetch = base;
  delete process.env.TAVILY_API_KEY;
});

test('marking adds up the four parts and needs an answer', async () => {
  const criteria = ['Issue', 'Rule', 'Application', 'Conclusion'].map((name) => ({ name, score: 30, comment: 'ok' }));
  gemini = [say({ text: JSON.stringify({ criteria, summary: 's', strengths: ['a'], improvements: [], check: [] }) })];
  const out: any = await (await gen({ kind: 'mark', type: 'problem', question: 'Q', text: 'A' })).json();
  expect(out.feedback.total).toBe(100);
  expect((await gen({ kind: 'mark', type: 'problem', question: 'Q' })).status).toBe(400);
  expect(writes).toEqual([]);
});

const big = (body: object) => fetch(`${base}/api/major`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: JSON.stringify(body) });
test('advanced actions validate what the model returns and save nothing', async () => {
  gemini = [say({ text: '{"message":"Define an offer.","score":9}' })];
  expect(await (await big({ action: 'tutor', topic: 'Offer', turns: [] })).json()).toEqual({ message: 'Define an offer.', score: null });
  gemini = [say({ text: JSON.stringify({ summary: 's', steps: [{ type: 'task', date: '2027-01-02', title: 'Read' }, { type: 'delete_all', date: '2027-01-02', title: 'x' }, { type: 'task', date: '2030-01-01', title: 'too late' }] }) })];
  const plan: any = await (await big({ action: 'autopilot', goal: 'g', today: '2026-12-30', deadline: '2027-01-30' })).json();
  expect(plan.steps.map((s: any) => s.type)).toEqual(['task', 'task']);
  gemini = [say({ text: 'NO SPEECH' })];
  expect(await (await big({ action: 'transcribe', audio: 'A'.repeat(2_000_000) })).json()).toEqual({ text: '' });
  expect((await big({ action: 'advocacy', transcript: [] })).status).toBe(400);
  expect((await big({ action: 'constructor' })).status).toBe(400);
  expect(writes).toEqual([]);
});
