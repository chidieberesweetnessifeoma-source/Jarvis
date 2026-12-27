// Used by both the interface and the server.

/** The next due date of a repeating task, or null if it does not repeat. */
export function nextDue(iso, recurrence, now = new Date()) {
  if (!['daily', 'weekly', 'monthly'].includes(recurrence)) return null;
  const first = new Date(iso ?? now);
  let next = first;
  for (let i = 1; i <= 1 || next <= now; i++) {
    next = new Date(first);
    if (recurrence === 'monthly') {
      next.setUTCDate(1); next.setUTCMonth(first.getUTCMonth() + i);
      const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
      next.setUTCDate(Math.min(first.getUTCDate(), last));
    } else next.setUTCDate(first.getUTCDate() + i * (recurrence === 'daily' ? 1 : 7));
  }
  return next.toISOString();
}

/** The row to create when a repeating task is completed. */
export function followUp(task) {
  const due = nextDue(task.due_at, task.recurrence);
  if (!due) return null;
  const shift = task.remind_at && task.due_at ? new Date(due) - new Date(task.due_at) : null;
  return { title: task.title, notes: task.notes ?? null, category: task.category, priority: task.priority, recurrence: task.recurrence, due_at: due,
    remind_at: shift === null ? null : new Date(+new Date(task.remind_at) + shift).toISOString() };
}
