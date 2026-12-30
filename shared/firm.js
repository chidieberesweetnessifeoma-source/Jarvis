// Law Firm Simulator rules: the steps of a matter, deadlines, scores and promotion.
export const STEPS = [
  { type: 'interview', title: 'Interview the client', days: 2 },
  { type: 'advice', title: 'Write the advice memo', days: 3 },
  { type: 'drafting', title: 'Redline the contract clause', days: 2 },
  { type: 'hearing', title: 'Argue the client’s position', days: 2 },
];
export const RANKS = [
  { name: 'Trainee', closed: 0, average: 0 },
  { name: 'Junior Associate', closed: 1, average: 50 },
  { name: 'Associate', closed: 3, average: 60 },
  { name: 'Senior Associate', closed: 6, average: 70 },
  { name: 'Partner', closed: 10, average: 80 },
];
export const dueDate = (days, now = new Date()) => new Date(now.getTime() + days * 86_400_000).toISOString();
/** One mark out of ten is lost for late work. */
export const finalScore = (score, due, now = new Date()) => Math.max(0, score - (due && now > new Date(due) ? 1 : 0));
export const matterPercent = (steps) => Math.round((steps.reduce((n, s) => n + (s.score ?? 0), 0) / (steps.length * 10)) * 100);
export function standing(matters) {
  const closed = matters.filter((m) => m.status === 'Closed' && m.steps?.length);
  const average = closed.length ? Math.round(closed.reduce((n, m) => n + matterPercent(m.steps), 0) / closed.length) : 0;
  const index = RANKS.reduce((best, r, i) => (closed.length >= r.closed && average >= r.average ? i : best), 0);
  return { closed: closed.length, average, rank: RANKS[index].name, next: RANKS[index + 1] ?? null };
}
