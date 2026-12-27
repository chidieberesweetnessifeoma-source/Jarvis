export type Timer = { kind: 'focus' | 'break'; minutes: number; endsAt: number; goal: string; course: string; left?: number };
export const remaining = (t: Timer, now = Date.now()) => Math.max(0, t.left ?? t.endsAt - now);
/** Whole minutes actually spent, so finishing early never records the full length. */
export const studied = (t: Timer, now = Date.now()) => Math.floor((t.minutes * 60000 - remaining(t, now)) / 60000);
export const clockText = (ms: number) => { const s = Math.ceil(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
