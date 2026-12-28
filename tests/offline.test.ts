import { beforeEach, expect, test } from 'vitest';
import { applyOps, enqueue, failed, flush, outcome, pending, type Op } from '../src/lib/offline';

const store: Record<string, string> = {};
Object.assign(globalThis, { localStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } } });
beforeEach(() => Object.keys(store).forEach((k) => delete store[k]));
const op = (type: Op['type'], id: string, values?: object): Op => ({ type, table: 'tasks', id, values: values as any, at: '2027-01-01T00:00:00Z' });

test('queued changes show on top of the device copy', () => {
  const rows = applyOps([{ id: 'a', title: 'old' }, { id: 'b' }], 'tasks', [op('insert', 'c', { title: 'new' }), op('update', 'a', { title: 'edited' }), op('remove', 'b')]);
  expect(rows.map((r) => [r.id, r.title])).toEqual([['c', 'new'], ['a', 'edited']]);
  expect(rows[0]).toMatchObject({ priority: 2, completed_at: null });
});

test('changes are sent in order, kept while offline, and refusals are reported', async () => {
  ['1', '2', '3'].forEach((id) => enqueue('u', op('insert', id)));
  const seen: string[] = [];
  await flush('u', async (o) => (seen.push(o.id), o.id === '1' ? 'done' : 'retry'));
  expect(pending('u').map((o) => o.id)).toEqual(['2', '3']);
  await flush('u', async (o) => (o.id === '2' ? { failed: 'bad value' } : 'done'));
  expect(seen).toEqual(['1', '2']);
  expect(pending('u')).toEqual([]);
  expect(failed('u')).toMatchObject([{ id: '2', error: 'bad value' }]);
});

test('only a real refusal gives up on a change', () => {
  const r = (status: number, code = '') => ({ status, error: { code, message: 'x' } });
  expect(outcome(r(0), 'insert')).toBe('retry');
  expect(outcome(r(401), 'update')).toBe('retry');
  expect(outcome(r(409, '23505'), 'insert')).toBe('done');
  expect(outcome(r(400, '23514'), 'insert')).toEqual({ failed: 'x' });
});
