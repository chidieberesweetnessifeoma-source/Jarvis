import type { Row } from './data';

export const SECTIONS = [
  ['command','Command Centre'],['hud','Command Mode'],['siri','Call with Siri'],['chat','JARVIS Chat'],['voice','Live Voice Assistant'],['daily','Daily Assistant'],
  ['academic','Academic Intelligence'],['revision','Revision Centre'],['classroom','Live Classroom'],['sight','JARVIS Sight'],['universe','Law Universe'],['missions','Mission Mode'],['exam','Exam Hall'],['pastq','Past Questions'],['viva','Surprise Viva'],['autopsy','Mistake Autopsy'],['road','Road to First Class'],['contracts','Contract War Room'],['mastery','Mastery Engine'],['autopilot','Autopilot'],['guardian','Guardian'],['firm','Law Firm'],['courtroom','Virtual Courtroom'],['research','Research Desk'],['lectures','Lecture Intelligence'],['brain','Second Brain'],['writing','Writing Studio'],['opportunities','Opportunities'],['calendar','Calendar'],['tasks','Task Manager'],['notes','Notes and Knowledge'],
  ['finance','Personal Finance'],['goals','Goals and Habits'],['automation','Automation Centre'],['files','File Manager'],
  ['media','Media Centre'],['memory','Memory Centre'],['settings','Settings'],['security','Security and Privacy'],
] as const;
export type SectionId = (typeof SECTIONS)[number][0];

export type Command = { type: 'add'; title: string } | { type: 'open'; id: SectionId } | { type: 'unknown' };

/** Simple fixed commands only. Natural language arrives with the AI brain in Phase 2. */
export function parseCommand(input: string): Command {
  const text = input.trim().replace(/^(hey )?jarvis[,:]?\s*/i, '').replace(/[.!?]+$/, '');
  const add = text.match(/^(?:add|create|new) (?:a )?task:?\s+(.+)$/i);
  if (add) return { type: 'add', title: add[1].slice(0, 200) };
  const open = text.match(/^(?:open|show|go to)\s+(?:the |my )?(.+)$/i);
  if (open) {
    const q = open[1].toLowerCase();
    const hit = SECTIONS.find(([id, name]) => id === q || name.toLowerCase().includes(q));
    if (hit) return { type: 'open', id: hit[0] };
  }
  return { type: 'unknown' };
}

export function groupTasks(tasks: Row[], now = new Date()) {
  const end = new Date(now); end.setHours(23, 59, 59, 999);
  const open = tasks.filter((t) => !t.completed_at);
  const due = (t: Row) => (t.due_at ? new Date(t.due_at) : null);
  return {
    overdue: open.filter((t) => due(t) && due(t)! < now),
    today: open.filter((t) => due(t) && due(t)! >= now && due(t)! <= end),
    upcoming: open.filter((t) => !due(t) || due(t)! > end),
    completed: tasks.filter((t) => t.completed_at),
  };
}

/** Today's date in the user's own timezone, as YYYY-MM-DD. */
export const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const n = (c: number, word: string) => `${c} ${word}${c === 1 ? '' : 's'}`;

/** Built only from stored records, so it cannot invent appointments or deadlines. */
export function briefing(tasks: Row[], events: Row[], now = new Date()) {
  const g = groupTasks(tasks, now);
  const today = events.filter((e) => new Date(e.starts_at).toDateString() === now.toDateString());
  const parts = [
    `You have ${n(g.overdue.length, 'overdue task')} and ${n(g.today.length, 'task')} still due today.`,
    today.length ? `Today's events: ${today.map((e) => e.title).join(', ')}.` : 'No events are saved for today.',
  ];
  const rank = (a: Row, b: Row) => a.priority - b.priority || String(a.due_at ?? '9').localeCompare(String(b.due_at ?? '9'));
  const top = [...g.overdue, ...g.today].sort(rank)[0] ?? [...g.upcoming].sort(rank)[0];
  parts.push(top ? `Start with: ${top.title}.` : 'Your task list is clear.');
  return parts.join(' ');
}

/** Events, task deadlines and reminders that fall on one day, in time order. */
export function agendaFor(day: Date, events: Row[], tasks: Row[], reminders: Row[], school: { classes?: Row[]; assignments?: Row[]; exams?: Row[] } = {}) {
  const on = (s?: string) => !!s && new Date(s).toDateString() === day.toDateString();
  return [
    ...events.filter((e) => on(e.starts_at)).map((row) => ({ row, at: row.starts_at as string, kind: 'Event' })),
    ...tasks.filter((t) => !t.completed_at && on(t.due_at)).map((row) => ({ row, at: row.due_at as string, kind: 'Deadline' })),
    ...reminders.filter((r) => !r.done && on(r.remind_at)).map((row) => ({ row, at: row.remind_at as string, kind: 'Reminder' })),
    ...(school.assignments ?? []).filter((a) => !a.completed_at && on(a.due_at)).map((row) => ({ row, at: row.due_at as string, kind: 'Assignment' })),
    ...(school.exams ?? []).filter((x) => on(x.starts_at)).map((row) => ({ row, at: row.starts_at as string, kind: 'Exam' })),
    ...(school.classes ?? []).filter((c) => c.weekday === day.getDay()).map((row) => {
      const [h, m] = String(row.start_time).split(':').map(Number);
      return { row, at: new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).toISOString(), kind: 'Class' };
    }),
  ].sort((a, b) => +new Date(a.at) - +new Date(b.at));
}

export function review(tasks: Row[], now = new Date()) {
  const g = groupTasks(tasks, now);
  const done = g.completed.filter((t) => new Date(t.completed_at).toDateString() === now.toDateString());
  const left = [...g.overdue, ...g.today];
  return `${done.length ? `Completed today: ${done.map((t) => t.title).join(', ')}.` : 'Nothing has been marked complete today.'} ${left.length ? `Still unfinished: ${left.map((t) => t.title).join(', ')}.` : 'Nothing due is left unfinished.'}`;
}
