import { expect, test } from 'vitest';
import { monthReport } from '../shared/money.js';
import { longest, streak } from '../shared/habits.js';
import { csvCell } from '../src/pages/Finance';
import { runTool } from '../server/chat.js';

test('a month is added exactly and compared with its budget', () => {
  const t = (kind: string, amount: number, occurred_on: string, category = 'Food') => ({ kind, amount, occurred_on, category });
  const r = monthReport([t('expense', 0.1, '2027-01-01'), t('expense', 0.2, '2027-01-31'), t('income', 10, '2027-01-02'), t('expense', 99, '2026-12-31')],
    [{ category: 'Food', month: '2027-01-01', amount: 0.25 }], '2027-01');
  expect(r).toMatchObject({ income: 10, expenses: 0.3, net: 9.7, categories: [{ category: 'Food', spent: 0.3, budget: 0.25 }] });
});

test('streaks cross months and survive an unticked today', () => {
  expect(streak(['2026-12-30', '2026-12-31', '2027-01-01'], 'daily', '2027-01-02')).toEqual({ current: 3, doneNow: false });
  expect(streak(['2026-12-30'], 'daily', '2027-01-02').current).toBe(0);
  // Sunday 27 December and Monday 28 December are different weeks.
  expect(streak(['2026-12-27', '2026-12-28'], 'weekly', '2027-01-03')).toEqual({ current: 2, doneNow: true });
  expect(longest(['2027-01-01', '2027-01-02', '2027-01-05'], 'daily')).toBe(2);
});

test('exported notes cannot run as spreadsheet formulas', () => {
  expect(csvCell('=1+1')).toBe(`"'=1+1"`);
});

test('JARVIS has no finance access until the owner allows it', async () => {
  const written: unknown[] = [];
  const sb = (settings: object) => ({ from: (table: string) => table === 'preferences'
    ? { select: () => ({ maybeSingle: async () => ({ data: { settings }, error: null }) }) }
    : { insert: async (row: unknown) => (written.push(row), { data: null, error: null }) } });
  const args = { kind: 'expense', amount: 500, category: 'Nonsense' };
  expect(await runTool(sb({}), 'add_transaction', args, { actions: [], memory: true })).toHaveProperty('error');
  expect(written).toHaveLength(0);
  expect(await runTool(sb({ jarvisFinance: true }), 'add_transaction', args, { actions: [], memory: true, offset: 0 })).toEqual({ saved: true });
  expect(written[0]).toMatchObject({ amount: 500, category: 'Other' });
  await runTool(sb({ jarvisFinance: true }), 'add_transaction', { kind: 'expense', amount: 5, category: 'Food' }, { actions: [], memory: true, offset: 0 });
  expect(written[1]).toMatchObject({ category: 'Food' });
});
