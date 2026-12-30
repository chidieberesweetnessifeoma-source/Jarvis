// How well each topic is known, from saved evidence only. Newer results count for more.
const HALF_LIFE = 45; // days
export function mastery({ cards = [], exams = [], logs = [] }, now = Date.now()) {
  const topics = new Map();
  const add = (name, value, weight, when) => {
    const key = String(name || 'General').trim().toLowerCase();
    const t = topics.get(key) ?? { topic: String(name || 'General').trim(), sum: 0, weight: 0, evidence: 0, last: 0 };
    topics.set(key, t);
    if (value === null) return;
    const at = new Date(when || now).getTime() || now;
    const w = weight * 0.5 ** (Math.max(0, now - at) / 86400000 / HALF_LIFE);
    t.sum += value * w; t.weight += w; t.evidence += 1; t.last = Math.max(t.last, at);
  };
  for (const c of cards) add(c.deck, c.reviews > 0 ? ((c.box || 1) - 1) / 4 : null, 0.4, c.created_at);
  for (const x of exams) (x.results ?? []).forEach((r, i) => r.marks > 0 && add(x.questions?.[i]?.topic, r.score / r.marks, 3, x.submitted_at || x.created_at));
  for (const l of logs) l.marks > 0 && add(l.topic, l.score / l.marks, 2, l.created_at);
  return [...topics.values()].map((t) => {
    const percent = t.weight ? Math.round((100 * t.sum) / t.weight) : null;
    return { topic: t.topic, percent, evidence: t.evidence, last: t.last,
      level: percent === null ? 'Not tested' : t.evidence < 3 ? 'Early sign' : percent >= 75 ? 'Strong' : percent >= 50 ? 'Developing' : 'Weak' };
  }).sort((a, b) => (a.percent ?? 101) - (b.percent ?? 101));
}
/** Average over every topic, counting untested ones as zero, so gaps are not hidden. */
export const readiness = (list) => (list.length ? Math.round(list.reduce((n, t) => n + (t.percent ?? 0), 0) / list.length) : null);
