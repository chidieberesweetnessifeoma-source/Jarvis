// Scores across mock exams, so weak topics stand out.
export function weakTopics(exams) {
  const totals = new Map();
  for (const exam of exams) (exam.results ?? []).forEach((r, i) => {
    const topic = exam.questions?.[i]?.topic || 'General', key = topic.trim().toLowerCase();
    const t = totals.get(key) ?? { topic, score: 0, marks: 0 };
    t.score += r.score; t.marks += r.marks; totals.set(key, t);
  });
  return [...totals.values()].filter((t) => t.marks > 0).map((t) => ({ topic: t.topic, percent: Math.round((100 * t.score) / t.marks) })).sort((a, b) => a.percent - b.percent);
}
export const secondsLeft = (exam, now = Date.now()) => Math.max(0, Math.round((new Date(exam.started_at).getTime() + exam.minutes * 60000 - now) / 1000));
