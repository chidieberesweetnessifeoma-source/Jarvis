const DAY = 864e5;
const num = (d) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY);
/** A day number, or a Monday-based week number. */
const period = (d, frequency) => (frequency === 'weekly' ? Math.floor((num(d) + 3) / 7) : num(d));

/** Consecutive days (or weeks). Today not yet ticked does not break the streak. */
export function streak(dates, frequency, today) {
  const done = new Set(dates.map((d) => period(d, frequency)));
  const now = period(today, frequency);
  let count = 0;
  for (let p = done.has(now) ? now : now - 1; done.has(p); p--) count++;
  return { current: count, doneNow: done.has(now) };
}

export function longest(dates, frequency) {
  const all = [...new Set(dates.map((d) => period(d, frequency)))].sort((a, b) => a - b);
  let best = 0, run = 0;
  all.forEach((p, i) => { run = i && p === all[i - 1] + 1 ? run + 1 : 1; best = Math.max(best, run); });
  return best;
}
