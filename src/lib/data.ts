import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env?.VITE_SUPABASE_URL;
const key = import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY;
export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null;

export type Row = { id: string; created_at: string; [k: string]: any };
export const TABLES = ['profiles','preferences','conversations','messages','tasks','courses','assignments','examinations',
  'timetable_events','study_sessions','grades','notes','folders','calendar_events','reminders','transactions','budgets',
  'savings_goals','personal_goals','habits','habit_logs','uploaded_files','saved_memories','automations','automation_logs'];

const k = (t: string) => `jarvis:${t}`;
function readLocal(t: string): Row[] {
  try { return JSON.parse(localStorage.getItem(k(t)) || '[]'); } catch { return []; }
}
function writeLocal(t: string, rows: Row[]) {
  try { localStorage.setItem(k(t), JSON.stringify(rows)); }
  catch { throw new Error('This browser refused to save. Private browsing or full storage can cause this.'); }
}
function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

/** One interface for both modes: Supabase when configured, this device otherwise. */
export const db = {
  async list(t: string): Promise<Row[]> {
    if (!supabase) return readLocal(t);
    const all: Row[] = [];
      for (;;) {
        const page = check(await supabase.from(t).select('*').order('created_at', { ascending: false }).order(t === 'preferences' ? 'user_id' : 'id').range(all.length, all.length + 999)) as Row[];
        all.push(...page);
        if (page.length < 1000) return all;
      }
  },
  async insert(t: string, values: Record<string, unknown>) {
    if (supabase) return void check(await supabase.from(t).insert(values));
    writeLocal(t, [{ id: crypto.randomUUID(), created_at: new Date().toISOString(), completed_at: null, ...values }, ...readLocal(t)]);
  },
  async update(t: string, id: string, values: Record<string, unknown>) {
    if (supabase) return void check(await supabase.from(t).update(values).eq('id', id));
    writeLocal(t, readLocal(t).map((r) => (r.id === id ? { ...r, ...values } : r)));
  },
  async remove(t: string, id: string) {
    if (supabase) return void check(await supabase.from(t).delete().eq('id', id));
    writeLocal(t, readLocal(t).filter((r) => r.id !== id));
  },
};
