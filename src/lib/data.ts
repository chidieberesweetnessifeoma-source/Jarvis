import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { applyOps, cached, cacheRows, enqueue, flush, outcome, pending, type Op, type Outcome } from './offline';

const url = import.meta.env?.VITE_SUPABASE_URL;
const key = import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY;
export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null;

export type Row = { id: string; created_at: string; [k: string]: any };
export const TABLES = ['profiles','preferences','conversations','messages','tasks','courses','assignments','examinations',
  'timetable_events','study_sessions','grades','notes','folders','calendar_events','reminders','transactions','budgets',
  'savings_goals','personal_goals','habits','habit_logs','uploaded_files','saved_memories','automations','automation_logs','flashcards','case_briefs','study_blocks','mock_exams','writings','opportunities','mastery_log','lectures','firm_matters','missions','past_reports','saved_reports'];
// Added after launch: the app must keep working before their setup file has been run.
const LATER = ['flashcards', 'case_briefs', 'study_blocks', 'mock_exams', 'writings', 'opportunities', 'mastery_log', 'lectures', 'firm_matters', 'missions', 'past_reports', 'saved_reports'];
export const missing = new Set<string>();

const k = (t: string) => `jarvis:${t}`;
function readLocal(t: string): Row[] {
  try { return JSON.parse(localStorage.getItem(k(t)) || '[]'); } catch { return []; }
}
function writeLocal(t: string, rows: Row[]) {
  try { localStorage.setItem(k(t), JSON.stringify(rows)); }
  catch { throw new Error('This browser refused to save. Private browsing or full storage can cause this.'); }
}
// Who the device copy belongs to. Set from the sign-in state before any data is read.
let userId = '';
export const setUser = (id: string) => { userId = id; };
const limit = () => AbortSignal.timeout(12_000); // a weak signal must not hang the app

async function send(op: Op): Promise<Outcome> {
  // Without a live session the request would be refused, so wait.
  const { data } = await supabase!.auth.getSession();
  if (data.session?.user.id !== userId) return 'retry';
  const table = supabase!.from(op.table);
  const request = op.type === 'insert' ? table.insert({ ...op.values, id: op.id }) : op.type === 'update' ? table.update(op.values!).eq('id', op.id) : table.delete().eq('id', op.id);
  return outcome(await request.abortSignal(limit()), op.type);
}
export const sync = () => (supabase && userId ? flush(userId, send) : Promise.resolve(0));

/** Saves now if possible; otherwise keeps the change on the device to send later. Order is always preserved. */
async function write(op: Op) {
  if (!pending(userId).length && navigator.onLine) {
    const result = await send(op);
    if (result === 'done') {
      const rows = cached<Row[]>(userId, op.table);
      if (rows) cacheRows(userId, op.table, applyOps(rows, op.table, [op]));
      return;
    }
    if (result !== 'retry') throw new Error(result.failed);
  }
  enqueue(userId, op);
  dispatchEvent(new Event('jarvis:queue'));
  if (navigator.onLine) await sync();
}
const op = (type: Op['type'], table: string, id: string, values?: Record<string, unknown>): Op => ({ type, table, id, values, at: new Date().toISOString() });

/** One interface for both modes: Supabase when configured, this device otherwise. */
export const db = {
  async list(t: string): Promise<Row[]> {
    if (!supabase) return readLocal(t);
    const fromDevice = (reason: string) => {
      const rows = cached<Row[]>(userId, t);
      const queued = pending(userId);
      if (!rows && !queued.some((o) => o.table === t) && navigator.onLine) throw new Error(reason);
      return applyOps(rows ?? [], t, queued) as Row[];
    };
    if (!navigator.onLine) return fromDevice('You are offline.');
    const all: Row[] = [];
    for (;;) {
      const r = await supabase.from(t).select('*').order('created_at', { ascending: false }).order(t === 'preferences' ? 'user_id' : 'id').range(all.length, all.length + 999).abortSignal(limit());
      if (r.error && LATER.includes(t) && /PGRST205|42P01/.test(r.error.code)) { missing.add(t); return applyOps([], t, pending(userId)) as Row[]; }
      missing.delete(t);
      if (r.error) {
        if (outcome(r, 'update') === 'retry') return fromDevice(r.error.message);
        throw new Error(r.error.message);
      }
      all.push(...(r.data as Row[]));
      if (r.data.length < 1000) break;
    }
    cacheRows(userId, t, all);
    return applyOps(all, t, pending(userId)) as Row[];
  },
  async insert(t: string, values: Record<string, unknown>) {
    // The id is chosen here so that sending the same change twice cannot create two rows.
    if (supabase) return write(op('insert', t, String(values.id ?? crypto.randomUUID()), values));
    writeLocal(t, [{ id: crypto.randomUUID(), created_at: new Date().toISOString(), completed_at: null, ...values }, ...readLocal(t)]);
  },
  async update(t: string, id: string, values: Record<string, unknown>) {
    if (supabase) return write(op('update', t, id, values));
    writeLocal(t, readLocal(t).map((r) => (r.id === id ? { ...r, ...values } : r)));
  },
  async remove(t: string, id: string) {
    if (supabase) return write(op('remove', t, id));
    writeLocal(t, readLocal(t).filter((r) => r.id !== id));
  },
};
