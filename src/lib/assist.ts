import { db, supabase } from './data';
import { remaining, type Timer } from './timer';

const TIMER = 'jarvis:timer';
export const offsetNow = () => -new Date().getTimezoneOffset();

/** Starts a focus timer unless one is running or paused. A finished session not yet recorded is saved first. */
export async function startStudyTimer({ minutes, goal }: { minutes: number; goal?: string }) {
  try {
    const old: Timer | null = JSON.parse(localStorage.getItem(TIMER) || 'null');
    if (old && remaining(old) > 0) return false;
    const timer: Timer = { kind: 'focus', minutes, endsAt: Date.now() + minutes * 60000, goal: goal ?? '', course: '' };
    localStorage.setItem(TIMER, JSON.stringify(timer));
    if (old?.kind === 'focus') {
      try { await db.insert('study_sessions', { minutes: old.minutes, course_id: old.course || null, focus_goal: old.goal || null, notes: null, started_at: new Date(old.endsAt - old.minutes * 60000).toISOString() }); }
      catch { localStorage.setItem(TIMER, JSON.stringify(old)); return false; } // keep it for Study Mode to record
    }
    return true;
  } catch { return false; }
}
export const openStudyMode = () => { try { sessionStorage.setItem('jarvis:tab', 'study'); } catch { /* opens courses */ } location.hash = '/academic'; };

export async function generate(body: Record<string, unknown>) {
  if (!supabase) throw new Error('This needs sign-in.');
  if (!navigator.onLine) throw new Error('This needs internet.');
  const { data } = await supabase.auth.getSession();
  const res = await fetch('/api/generate', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${data.session?.access_token}` }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Server error ${res.status}`);
  return json;
}

/** Shrinks a camera photo so it uploads quickly and fits the server's limit. */
export async function shrinkPhoto(file: File) {
  const picture = await createImageBitmap(file).catch(() => { throw new Error('That picture could not be opened. Use a JPG or PNG.'); });
  const scale = Math.min(1, 1800 / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale); canvas.height = Math.round(picture.height * scale);
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82).split(',')[1];
}
