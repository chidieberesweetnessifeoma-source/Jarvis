import { useEffect, useState } from 'react';
import { supabase } from './data';
import { cached, cacheRows } from './offline';

const KEY = 'jarvis:settings';
async function read(): Promise<Record<string, any>> {
  if (!supabase) { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } }
  const user = (await supabase.auth.getSession()).data.session?.user.id ?? '';
  const { data, error } = await supabase.from('preferences').select('settings').maybeSingle();
  if (error) {
    const copy = cached<Record<string, any>>(user, 'settings');
    if (copy) return copy;
    throw new Error(error.message);
  }
  cacheRows(user, 'settings', data?.settings ?? {});
  return data?.settings ?? {};
}

/** Small per-user settings, stored with the account so they follow the user between devices. */
export function useSettings() {
  const [settings, setSettings] = useState<Record<string, any>>({});
  const [error, setError] = useState('');
  useEffect(() => { read().then(setSettings).catch((e) => setError(e.message)); }, []);
  async function save(change: Record<string, unknown>) {
    try {
      if (supabase && !navigator.onLine) throw new Error('settings need internet.');
      const next = { ...(await read()), ...change };
      if (supabase) {
        const { data } = await supabase.auth.getUser();
        const { error } = await supabase.from('preferences').upsert({ user_id: data.user!.id, settings: next });
        if (error) throw new Error(error.message);
        cacheRows(data.user!.id, 'settings', next);
      } else localStorage.setItem(KEY, JSON.stringify(next));
      setSettings(next); setError('');
      return true;
    } catch (e) { setError(`Not saved: ${(e as Error).message}`); return false; }
  }
  return { settings, save, error };
}
