// Flashcard scheduling, quizzes, study plans and the daily briefing. Fixed rules, no AI, so results are predictable.
const INTERVALS = [1, 2, 4, 8, 16]; // days, by box number
export const addDays = (day, n) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** Right answers move a card to a longer gap; a miss brings it back today. */
export function review(card, got, today) {
  const box = got ? Math.min(5, (card.box || 1) + 1) : 1;
  return { box, due_on: got ? addDays(today, INTERVALS[(card.box || 1) - 1]) : today, reviews: (card.reviews || 0) + 1, lapses: (card.lapses || 0) + (got ? 0 : 1) };
}
export const dueCards = (cards, today) => cards.filter((c) => !c.due_on || c.due_on <= today).sort((a, b) => (a.box || 1) - (b.box || 1));

const shuffle = (list, random) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** Multiple choice from the user's own cards; wrong options are other cards' answers. Needs four different answers. */
export function makeQuiz(cards, count = 10, random = Math.random) {
  const answers = [...new Set(cards.map((c) => c.back.trim()))];
  if (answers.length < 4) return [];
  return shuffle(cards, random).slice(0, count).map((card) => {
    const right = card.back.trim();
    return { card, question: card.front, answer: right, options: shuffle([right, ...shuffle(answers.filter((a) => a !== right), random).slice(0, 3)], random) };
  });
}

/**
 * Spreads each exam's topics over the days before it, nearest exam first.
 * exams: [{ id, date: 'YYYY-MM-DD', title, topics: string[] }]
 */
export function planStudy(exams, today, blocksPerDay, minutes) {
  const load = {}, blocks = [], warnings = [];
  for (const exam of [...exams].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!exam.topics.length) continue;
    if (exam.date < today) { warnings.push(`${exam.title} has passed, so it was left out.`); continue; }
    const days = [];
    for (let d = today; d < exam.date; d = addDays(d, 1)) days.push(d);
    if (!days.length) days.push(today);
    let crowded = false;
    exam.topics.forEach((topic, i) => {
      const from = Math.floor((i * days.length) / exam.topics.length);
      const order = [...days.slice(from), ...days.slice(0, from).reverse()];
      let day = order.find((d) => (load[d] ?? 0) < blocksPerDay);
      if (!day) { day = days.reduce((best, d) => ((load[d] ?? 0) < (load[best] ?? 0) ? d : best), days[0]); crowded = true; }
      load[day] = (load[day] ?? 0) + 1;
      blocks.push({ exam_id: exam.id, topic, day, minutes });
    });
    if (crowded) warnings.push(`${exam.title}: there is not enough time, so some days have more than your limit.`);
  }
  return { blocks: blocks.sort((a, b) => a.day.localeCompare(b.day)), warnings };
}

/** Today's briefing from saved records only. offset is minutes east of UTC. */
export function dailyBriefing(data, now, offset) {
  const shift = (t) => new Date(+new Date(t) + offset * 60000).toISOString();
  const today = shift(now).slice(0, 10);
  const day = (t) => (t ? shift(t).slice(0, 10) : '');
  const at = (t) => shift(t).slice(11, 16);
  const list = (items) => items.join('; ');
  const { classes = [], assignments = [], exams = [], tasks = [], reminders = [], events = [], cards = [], blocks = [] } = data;
  const parts = [];
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const lessons = classes.filter((c) => c.weekday === weekday).sort((a, b) => a.start_time.localeCompare(b.start_time));
  parts.push(lessons.length ? `Classes today: ${list(lessons.map((c) => `${c.title} at ${c.start_time.slice(0, 5)}`))}.` : 'No classes are saved for today.');
  const todays = events.filter((e) => day(e.starts_at) === today);
  if (todays.length) parts.push(`Events: ${list(todays.map((e) => `${e.title} at ${at(e.starts_at)}`))}.`);
  const open = assignments.filter((a) => !a.completed_at && a.due_at && day(a.due_at) <= addDays(today, 7)).sort((a, b) => a.due_at.localeCompare(b.due_at));
  if (open.length) parts.push(`Assignments: ${list(open.slice(0, 5).map((a) => `${a.title}, ${day(a.due_at) < today ? 'overdue' : day(a.due_at) === today ? 'due today' : `due ${day(a.due_at)}`}`))}.`);
  const soon = exams.filter((x) => x.starts_at && day(x.starts_at) >= today && day(x.starts_at) <= addDays(today, 14)).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  if (soon.length) parts.push(`Exams within two weeks: ${list(soon.map((x) => `${x.title} on ${day(x.starts_at)}`))}.`);
  const due = tasks.filter((t) => !t.completed_at && t.due_at && day(t.due_at) <= today);
  if (due.length) parts.push(`Tasks due or overdue: ${list(due.slice(0, 5).map((t) => t.title))}${due.length > 5 ? `; and ${due.length - 5} more` : ''}.`);
  const pings = reminders.filter((r) => !r.done && day(r.remind_at) === today);
  if (pings.length) parts.push(`Reminders: ${list(pings.map((r) => `${r.title} at ${at(r.remind_at)}`))}.`);
  const over = new Set(exams.filter((x) => x.starts_at && day(x.starts_at) < today).map((x) => x.id));
  const study = blocks.filter((b) => !b.done && b.day <= today && !over.has(b.exam_id));
  if (study.length) parts.push(`Study plan: ${list(study.slice(0, 5).map((b) => b.topic))}${study.length > 5 ? `; and ${study.length - 5} more` : ''}.`);
  const count = dueCards(cards, today).length;
  if (count) parts.push(`${count} flashcard${count === 1 ? ' is' : 's are'} due for review.`);
  return parts.join(' ');
}
