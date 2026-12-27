import { useEffect, useState } from 'react';
import { supabase } from './data';

const KEY = 'jarvis:settings';
async function read(): Promise<Record<string, any>> {
  if (!supabase) { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } }
  const { data, error } = await supabase.from('preferences').select('settings').maybeSingle();
  if (error) throw new Error(error.message);
  return data?.settings ?? {};
}

/** Small per-user settings, stored with the account so they follow the user between devices. */
export function useSettings() {
  const [settings, setSettings] = useState<Record<string, any>>({});
  const [error, setError] = useState('');
  useEffect(() => { read().then(setSettings).catch((e) => setError(e.message)); }, []);
  async function save(change: Record<string, unknown>) {
    try {
      const next = { ...(await read()), ...change };
      if (supabase) {
        const { data } = await supabase.auth.getUser();
        const { error } = await supabase.from('preferences').upsert({ user_id: data.user!.id, settings: next });
        if (error) throw new Error(error.message);
      } else localStorage.setItem(KEY, JSON.stringify(next));
      setSettings(next); setError('');
      return true;
    } catch (e) { setError(`Not saved: ${(e as Error).message}`); return false; }
  }
  return { settings, save, error };
}
