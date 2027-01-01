// "Hey Siri, Jarvis": an Apple Shortcut sends what was said; the reply is plain text for Siri to speak.
import { createClient } from '@supabase/supabase-js';
import { gemini } from './chat.js';

const string = (v, max) => String(v ?? '').trim().slice(0, max);
const reply = (content) => content.parts.filter((p) => !p.thought).map((p) => p.text ?? '').join('').trim();
const parse = (t) => { try { return JSON.parse(t.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { return null; } };
const list = (label, items) => (items?.length ? `${label}: ${items.map((x) => x.replace(/\s+/g, ' ')).join(', ')}.` : '');

export const spokenBrief = (b) => [list('Classes today', b.classes), list('Due', b.due), list('Reminders', b.reminders), list('Exams coming', b.exams)].filter(Boolean).join(' ') || 'Nothing is due today.';

/** Carries out one spoken order. `rpc` reaches the database with the Siri key and nothing else. */
export async function obey(said, rpc, ai, now = new Date()) {
  const brief = await rpc('brief', {});
  if (brief.error === 'key') return 'This Siri key is not valid. Make a new one in JARVIS, under Call with Siri.';
  if (brief.error === 'limit') return 'You have reached today\'s limit.';
  if (brief.error) return 'I could not reach your data.';
  const local = now.toLocaleString('en-GB', { timeZone: brief.timezone, dateStyle: 'full', timeStyle: 'long' });
  const data = parse(await ai(`You turn one spoken order from a Nigerian law student into JSON. It is now ${local}, timezone ${brief.timezone}. Reply with only {"action": "add_task" | "add_reminder" | "add_note" | "add_event" | "brief" | "answer", "title": string, "body": string, "at": ISO 8601 with UTC offset or "", "answer": string}. Use "brief" when they ask about their day, deadlines, classes or exams. Use "answer" for general questions: answer in at most three short spoken sentences, say when you are not sure, and never invent cases or statutes. For anything you cannot do (deleting, changing, money, controlling other apps), use "answer" and say to open JARVIS.`, said));
  if (!data) return 'I did not understand that. Please say it again.';
  if (data.action === 'brief') return spokenBrief(brief);
  if (!['add_task', 'add_reminder', 'add_note', 'add_event'].includes(data.action)) return string(data.answer, 900) || 'I did not understand that.';
  const title = string(data.title, 200);
  const done = await rpc(data.action, { title, body: string(data.body, 4000), at: string(data.at, 40) });
  if (done.error === 'time') return 'Tell me the day and time as well.';
  if (done.error) return 'That was not saved.';
  return `Saved ${data.action.slice(4)}: ${title}${done.when ? `, ${done.when}` : ''}.`;
}

export async function shortcut(req, res) {
  res.type('text/plain').set('cache-control', 'no-store');
  const url = process.env.VITE_SUPABASE_URL, anon = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const key = string(req.headers['x-jarvis-key'], 100), said = string(req.body?.text, 1000);
  if (!url || !anon || !process.env.GEMINI_API_KEY) return res.status(503).send('JARVIS is not configured yet.');
  if (key.length < 30) return res.status(401).send('The Siri key is missing from the shortcut.');
  if (!said) return res.status(400).send('I did not hear anything.');
  const sb = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const rpc = async (action, args) => {
    const { data, error } = await sb.rpc('shortcut_do', { p_key: key, p_action: action, p_args: args });
    if (error) { console.error('Shortcut database error:', error.message); return { error: 'database' }; }
    return data;
  };
  const ai = async (system, text) => reply(await gemini(system, [{ role: 'user', parts: [{ text }] }], null, { responseMimeType: 'application/json' }, 25_000));
  try { res.send(await obey(said, rpc, ai)); }
  catch (e) { console.error('Shortcut failed:', e.message); res.status(e.status === 429 ? 429 : 500).send(e.status === 429 ? 'The free AI limit has been reached. Try later.' : 'Something went wrong. Try again.'); }
}
