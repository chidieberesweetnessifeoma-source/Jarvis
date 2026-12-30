import { expect, test } from 'vitest';
import { briefing, groupTasks, parseCommand, SECTIONS } from '../src/lib/logic';

const now = new Date('2026-12-27T12:00:00Z');
const task = (o: object) => ({ id: '1', created_at: '', priority: 2, title: 't', completed_at: null, due_at: null, ...o });

test('commands', () => {
  expect(parseCommand('JARVIS, add task Read Torts.')).toEqual({ type: 'add', title: 'Read Torts' });
  expect(parseCommand('open calendar')).toEqual({ type: 'open', id: 'calendar' });
  expect(parseCommand('how much did I spend?')).toEqual({ type: 'unknown' });
  expect(SECTIONS).toHaveLength(23);
});
test('task grouping', () => {
  const g = groupTasks([task({ due_at: '2026-12-26T00:00:00Z' }), task({ due_at: '2026-12-29T00:00:00Z' }), task({ completed_at: 'x' })], now);
  expect([g.overdue.length, g.upcoming.length, g.completed.length]).toEqual([1, 1, 1]);
});
test('briefing only reports stored data', () => {
  expect(briefing([], [], now)).toContain('No events are saved');
  expect(briefing([task({ title: 'Essay' })], [], now)).toContain('Start with: Essay');
});
