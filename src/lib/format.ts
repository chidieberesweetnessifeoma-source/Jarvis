import { db, type Row } from './data';
import { followUp } from '../../shared/dates';

export type Act = (change: () => Promise<unknown>) => Promise<boolean>;
export const when = (s: string) => new Date(s).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
export const clock = (s: string) => new Date(s).toLocaleTimeString([], { timeStyle: 'short' });
/** ISO text to the value a datetime-local input wants, in local time. */
export const toInput = (iso?: string | null) => { if (!iso) return ''; const d = new Date(iso); return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
export const fromInput = (v: string) => (v ? new Date(v).toISOString() : null);

/** Completes or reopens a task. A repeating task hands its schedule to a new copy. */
export async function toggleTask(t: Row) {
  if (t.completed_at) return db.update('tasks', t.id, { completed_at: null });
  const next = followUp(t);
  if (next) await db.insert('tasks', next);
  await db.update('tasks', t.id, { completed_at: new Date().toISOString(), recurrence: null });
}

/** A calendar file with an alert, so Apple Calendar can notify even when JARVIS is closed. */
export function icsFile(title: string, start: string, end?: string | null, location?: string | null) {
  const stamp = (d: string | number) => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, '\\$&');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PROJECT JARVIS//EN', 'BEGIN:VEVENT', `UID:${crypto.randomUUID()}@jarvis`, `DTSTAMP:${stamp(Date.now())}`,
    `DTSTART:${stamp(start)}`, `DTEND:${stamp(end || +new Date(start) + 30 * 60000)}`, `SUMMARY:${esc(title)}`, ...(location ? [`LOCATION:${esc(location)}`] : []),
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
export function toAppleCalendar(title: string, start: string, end?: string | null, location?: string | null) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([icsFile(title, start, end, location)], { type: 'text/calendar' }));
  a.download = `${title.replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 40) || 'event'}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
