import { expect, test } from 'vitest';
import { followUp, nextDue } from '../shared/dates.js';
import { icsFile } from '../src/lib/format';
import { agendaFor, review } from '../src/lib/logic';

const now = new Date('2026-12-27T12:00:00Z');
test('repeating tasks move to the next future date', () => {
  expect(nextDue('2026-12-28T09:00:00Z', 'daily', now)).toBe('2026-12-29T09:00:00.000Z');
  expect(nextDue('2026-12-01T09:00:00Z', 'weekly', now)).toBe('2026-12-29T09:00:00.000Z');
  expect(nextDue('2027-01-31T09:00:00Z', 'monthly', now)).toBe('2027-02-28T09:00:00.000Z');
  expect(followUp({ title: 'x', recurrence: null })).toBeNull();
});
test('agenda and review use stored data only', () => {
  const r = { id: '1', created_at: '', title: 'Essay', completed_at: null, due_at: '2026-12-27T15:00:00Z' };
  expect(agendaFor(now, [], [r], []).map((a) => a.kind)).toEqual(['Deadline']);
  expect(review([r], now)).toContain('Still unfinished: Essay');
});
test('calendar file carries an alert and escapes text', () => {
  const ics = icsFile('Read, then rest', '2026-12-28T17:00:00Z');
  expect(ics).toContain('DTSTART:20261228T170000Z');
  expect(ics).toContain('SUMMARY:Read\\, then rest');
  expect(ics).toContain('BEGIN:VALARM');
});
