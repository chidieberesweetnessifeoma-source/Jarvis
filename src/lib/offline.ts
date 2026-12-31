/** Device cache and a queue of changes made without internet. Pure logic: the caller supplies the sender. */
export type Op = { type: 'insert' | 'update' | 'remove'; table: string; id: string; values?: Record<string, unknown>; at: string };
export type Outcome = 'done' | 'retry' | { failed: string };
export type Failed = Op & { error: string };
type AnyRow = { id: string; [k: string]: any };

const get = <T>(k: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? fallback; } catch { return fallback; } };
function put(k: string, v: unknown) {
  try { localStorage.setItem(k, JSON.stringify(v)); }
  catch { throw new Error('This device refused to save. Storage may be full or private browsing is on.'); }
}

// The values the database would fill in, so a row made offline displays correctly.
const DEFAULTS: Record<string, object> = {
  tasks: { category: 'Personal', priority: 2 }, assignments: { priority: 2 }, notes: { body: '', tags: [], pinned: false }, reminders: { done: false },
  personal_goals: { progress: 0, horizon: 'short' }, savings_goals: { saved: 0 }, habits: { frequency: 'daily' },
  flashcards: { box: 1, reviews: 0, lapses: 0 }, study_blocks: { done: false }, case_briefs: { facts: '', issue: '', holding: '', reasoning: '', notes: '' },
  missions: { status: 'Queued', stage: 0, attempts: 0, results: {} },
  firm_matters: { chat: [], steps: [], stage: 0, status: 'Open' }, mastery_log: { source: 'tutor' }, lectures: { transcript: '', notes: '' }, mock_exams: { answers: [], results: null, started_at: null, submitted_at: null }, writings: { kind: 'assignment', brief: '', body: '' }, opportunities: { kind: 'Scholarship', status: 'Saved', notes: '' },
};

export function applyOps(rows: AnyRow[], table: string, ops: Op[]): AnyRow[] {
  return ops.filter((o) => o.table === table).reduce((list, o) => {
    if (o.type === 'insert') return [{ created_at: o.at, started_at: o.at, completed_at: null, ...DEFAULTS[table], ...o.values, id: o.id }, ...list.filter((r) => r.id !== o.id)];
    if (o.type === 'update') return list.map((r) => (r.id === o.id ? { ...r, ...o.values } : r));
    return list.filter((r) => r.id !== o.id);
  }, rows);
}

const queueKey = (user: string) => `jarvis:queue:${user}`;
const failedKey = (user: string) => `jarvis:failed:${user}`;
export const pending = (user: string) => get<Op[]>(queueKey(user), []);
export const failed = (user: string) => get<Failed[]>(failedKey(user), []);
export const clearFailed = (user: string) => localStorage.removeItem(failedKey(user));
export const enqueue = (user: string, op: Op) => put(queueKey(user), [...pending(user), op]);

export const cacheRows = (user: string, table: string, rows: unknown) => { try { put(`jarvis:cache:${user}:${table}`, rows); } catch { /* a cache is optional */ } };
export const cached = <T>(user: string, table: string) => get<T | null>(`jarvis:cache:${user}:${table}`, null);

/** Removes downloaded copies. Unsent changes are kept unless everything is being erased. */
export function forget(user: string, everything = false) {
  Object.keys(localStorage).filter((k) => k.startsWith(`jarvis:cache:${user}:`) || (everything && (k === queueKey(user) || k === failedKey(user)))).forEach((k) => localStorage.removeItem(k));
}

const running = new Map<string, Promise<number>>();
/** Sends queued changes in order. Stops when the connection is unavailable. Returns how many were sent. */
export function flush(user: string, send: (op: Op) => Promise<Outcome>) {
  let job = running.get(user);
  if (!job) {
    job = (async () => {
      let sent = 0;
      for (let op = pending(user)[0]; op; op = pending(user)[0]) {
        const result = await send(op);
        if (result === 'retry') break;
        if (result === 'done') {
          sent++;
          // Keep the downloaded copy in step, in case the next read happens offline.
          const rows = cached<AnyRow[]>(user, op.table);
          if (rows) cacheRows(user, op.table, applyOps(rows, op.table, [op]));
        } else put(failedKey(user), [...failed(user), { ...op, error: result.failed }]);
        put(queueKey(user), pending(user).slice(1));
      }
      return sent;
    })().finally(() => running.delete(user));
    running.set(user, job);
  }
  return job;
}

/** Turns a Supabase reply into what to do with the change. */
export function outcome(r: { status: number; error: { code?: string; message: string } | null }, type: Op['type']): Outcome {
  if (!r.error) return 'done';
  // Already saved by an earlier attempt whose reply was lost.
  if (type === 'insert' && r.error.code === '23505') return 'done';
  // No connection, timeout, server trouble or an expired sign-in: try again later, never drop.
  if (!r.status || r.status >= 500 || [401, 403, 408, 429].includes(r.status)) return 'retry';
  return { failed: r.error.message };
}
