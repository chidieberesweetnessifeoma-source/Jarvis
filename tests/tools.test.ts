import { expect, test } from 'vitest';
// @ts-ignore plain JavaScript server
import { runTool } from '../server/chat.js';

/** A fake database that records writes and returns the given rows for any query. */
function fake(rows: any[] = []) {
  const writes: [string, string, any][] = [];
  const sb = { from(table: string) {
    const q: any = { then: (done: any) => done({ data: rows, error: null }) };
    for (const m of ['select', 'eq', 'is', 'order', 'limit']) q[m] = () => q;
    for (const m of ['insert', 'update']) q[m] = (v: any) => { writes.push([table, m, v]); return q; };
    return q;
  } };
  return { sb, writes };
}
const run = async (name: string, args: object, rows?: any[]) => { const f = fake(rows), ctx = { actions: [] as string[], memory: true }; return { out: await runTool(f.sb, name, args, ctx), ...f, ctx }; };

test('events, reminders and notes are saved only when valid', async () => {
  expect((await run('add_event', { title: 'Moot', starts_at: '2026-12-28T10:00:00Z' })).ctx.actions).toEqual(['Event saved: Moot']);
  expect((await run('add_event', { title: 'Moot', starts_at: '2026-12-28T10:00:00Z', ends_at: '2026-12-28T09:00:00Z' })).writes).toEqual([]);
  expect((await run('add_reminder', { title: 'Call', remind_at: 'soon' })).writes).toEqual([]);
  expect((await run('add_note', { title: 'N', body: 'b' })).writes[0][0]).toBe('notes');
});
test('updating a task sends only the change', async () => {
  const r = await run('update_task', { id: '1', due_at: '2026-12-28T18:00:00+00:00' }, [{ title: 'Read' }]);
  expect(r.writes[0][2]).toEqual({ due_at: '2026-12-28T18:00:00.000Z' });
});
test('completing a repeating task creates the next one', async () => {
  const r = await run('complete_task', { id: '1' }, [{ id: '1', title: 'Read', recurrence: 'daily', due_at: '2030-01-01T10:00:00Z' }]);
  expect(r.writes.map((w) => w[1])).toEqual(['update', 'insert', 'update']);
});
test('notes tagged private are hidden from JARVIS', async () => {
  const r = await run('search_notes', {}, [{ title: 'Open', body: '', tags: [] }, { title: 'Secret', body: '', tags: ['Private'] }]);
  expect(r.out.notes.map((n: any) => n.title)).toEqual(['Open']);
});
