// Road to First Class: points come only from work that is recorded in the app.
import { mastery, readiness } from './mastery.js';
const marked = (x) => (x.results ?? []).reduce((n, r) => ({ score: n.score + (r.score || 0), marks: n.marks + (r.marks || 0) }), { score: 0, marks: 0 });

export function road(data, now = Date.now()) {
  const xp = [
    ['Study time', Math.round((data.study_sessions ?? []).reduce((n, s) => n + (s.minutes || 0), 0) / 2)],
    ['Tasks and assignments', 10 * [...(data.tasks ?? []), ...(data.assignments ?? [])].filter((t) => t.completed_at).length],
    ['Mock exams', (data.mock_exams ?? []).filter((x) => x.results).reduce((n, x) => { const m = marked(x); return n + 50 + (m.marks ? Math.round((100 * m.score) / m.marks) : 0); }, 0)],
    ['Lessons and vivas', (data.mastery_log ?? []).reduce((n, l) => n + 5 + (l.marks ? Math.round((10 * l.score) / l.marks) : 0), 0)],
    ['Law firm matters', 200 * (data.firm_matters ?? []).filter((m) => m.status === 'Closed').length],
  ];
  const total = xp.reduce((n, [, v]) => n + v, 0);
  const level = Math.floor(Math.sqrt(total / 100)) + 1;
  const skills = mastery({ cards: data.flashcards ?? [], exams: data.mock_exams ?? [], logs: data.mastery_log ?? [] }, now);
  const overall = readiness(skills) ?? 0;
  const bosses = (data.examinations ?? []).filter((e) => e.starts_at && new Date(e.starts_at).getTime() > now)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at)).slice(0, 5)
    .map((e) => { const near = skills.filter((s) => s.topic.length > 2 && e.title.toLowerCase().includes(s.topic.toLowerCase()));
      return { id: e.id, title: e.title, days: Math.ceil((new Date(e.starts_at).getTime() - now) / 86400000), ready: near.length ? readiness(near) : overall, matched: near.length > 0 }; });
  return { xp, total, level, floor: 100 * (level - 1) ** 2, next: 100 * level ** 2, skills, bosses };
}
