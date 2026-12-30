// Spots falling behind, and spreads overdue work over the coming days. Fixed rules, so it is predictable.
const day = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const plus = (now, n) => { const d = new Date(now); d.setDate(d.getDate() + n); return d; };

export function risks({ tasks = [], assignments = [], exams = [], blocks = [], cards = [], sessions = [], topics = [] }, now = new Date()) {
  const today = day(now), out = [];
  const late = tasks.filter((t) => !t.completed_at && t.due_at && new Date(t.due_at) < now).length + assignments.filter((a) => !a.completed_at && a.due_at && new Date(a.due_at) < now).length;
  if (late) out.push({ level: late > 3 ? 'high' : 'medium', text: `${late} task${late === 1 ? ' or assignment is' : 's or assignments are'} overdue.` });
  const over = new Set(exams.filter((x) => x.starts_at && day(x.starts_at) < today).map((x) => x.id));
  const missed = blocks.filter((b) => !b.done && b.day < today && !over.has(b.exam_id)).length;
  if (missed) out.push({ level: 'medium', text: `${missed} planned study session${missed === 1 ? ' was' : 's were'} missed.` });
  const soon = exams.filter((x) => x.starts_at && day(x.starts_at) >= today && day(x.starts_at) <= day(plus(now, 14)));
  const weak = topics.filter((t) => t.percent === null || t.percent < 50).length;
  if (soon.length && weak) out.push({ level: 'high', text: `${soon.length} exam${soon.length === 1 ? '' : 's'} within two weeks and ${weak} weak or untested topic${weak === 1 ? '' : 's'}.` });
  const due = cards.filter((c) => !c.due_on || c.due_on <= today).length;
  if (due >= 20) out.push({ level: 'medium', text: `${due} flashcards are waiting for review.` });
  if (sessions.length && !sessions.some((s) => new Date(s.started_at) > plus(now, -3))) out.push({ level: 'medium', text: 'No study time has been recorded for three days.' });
  return out;
}

/** New dates for overdue tasks and missed sessions: at most perDay each day, oldest first, never after the exam. */
export function catchUp({ tasks = [], blocks = [], exams = [] }, now = new Date(), perDay = 3) {
  const today = day(now);
  const load = {};
  for (const t of tasks) if (!t.completed_at && t.due_at && new Date(t.due_at) >= now) load[day(t.due_at)] = (load[day(t.due_at)] ?? 0) + 1;
  for (const b of blocks) if (!b.done && b.day >= today) load[b.day] = (load[b.day] ?? 0) + 1;
  const last = new Map(exams.filter((x) => x.starts_at).map((x) => [x.id, day(x.starts_at)]));
  const items = [
    ...tasks.filter((t) => !t.completed_at && t.due_at && new Date(t.due_at) < now).map((t) => ({ table: 'tasks', id: t.id, title: t.title, from: day(t.due_at), limit: null })),
    ...blocks.filter((b) => !b.done && b.day < today && !(last.get(b.exam_id) < today)).map((b) => ({ table: 'study_blocks', id: b.id, title: b.topic, from: b.day, limit: last.get(b.exam_id) ?? null })),
  ].sort((a, b) => (a.limit ?? '9').localeCompare(b.limit ?? '9') || a.from.localeCompare(b.from)); // sessions tied to an exam get the early days
  return items.map((item) => {
    let to = day(plus(now, 1));
    for (let n = 1; n <= 60; n++) {
      const d = day(plus(now, n));
      if (item.limit && d >= item.limit) { to = day(plus(now, 1)) < item.limit ? to : today; break; }
      to = d;
      if ((load[d] ?? 0) < perDay) break;
    }
    load[to] = (load[to] ?? 0) + 1;
    return { table: item.table, id: item.id, title: item.title, from: item.from, to };
  });
}
