import { expect, test } from 'vitest';
import { dailyBriefing, dueCards, makeQuiz, planStudy, review } from '../shared/study.js';
import { practicePrompt } from '../server/voice.js';

test('cards move further apart when known and return today when missed', () => {
  expect(review({ box: 1 }, true, '2026-12-30')).toMatchObject({ box: 2, due_on: '2026-12-31', lapses: 0 });
  expect(review({ box: 5 }, true, '2026-12-30')).toMatchObject({ box: 5, due_on: '2027-01-15' });
  expect(review({ box: 4, lapses: 1 }, false, '2026-12-30')).toMatchObject({ box: 1, due_on: '2026-12-30', lapses: 2 });
  expect(dueCards([{ due_on: '2027-01-01' }, { due_on: '2026-12-30' }], '2026-12-30')).toHaveLength(1);
});
test('a quiz always contains the right answer once, and needs four answers', () => {
  const cards = ['a', 'b', 'c', 'd', 'e'].map((x) => ({ front: x, back: x.toUpperCase() }));
  for (const q of makeQuiz(cards)) { expect(q.options).toHaveLength(4); expect(q.options.filter((o) => o === q.answer)).toHaveLength(1); expect(new Set(q.options).size).toBe(4); }
  expect(makeQuiz(cards.slice(0, 3))).toEqual([]);
});
test('a study plan fits before each exam, keeps the limit and warns when it cannot', () => {
  const plan = planStudy([{ id: 'e', title: 'Tort', date: '2027-01-03', topics: ['1', '2', '3', '4'] }], '2026-12-30', 1, 30);
  expect(plan.blocks.map((b) => b.day)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  expect(plan.warnings).toEqual([]);
  const tight = planStudy([{ id: 'e', title: 'Tort', date: '2026-12-30', topics: ['1', '2'] }], '2026-12-30', 1, 30);
  expect(tight.blocks).toHaveLength(2);
  expect(tight.warnings[0]).toContain('not enough time');
  expect(planStudy([{ id: 'e', title: 'Old', date: '2026-01-01', topics: ['1'] }], '2026-12-30', 2, 30).blocks).toEqual([]);
});
test('the briefing uses only saved records, in local time', () => {
  const text = dailyBriefing({ classes: [{ title: 'Contract', weekday: 3, start_time: '09:00:00' }], exams: [{ title: 'Tort', starts_at: '2027-01-05T09:00:00Z' }], cards: [{ due_on: '2026-12-30' }] }, new Date('2026-12-29T23:30:00Z'), 60);
  expect(text).toContain('Contract at 09:00');
  expect(text).toContain('Tort on 2027-01-05');
  expect(text).toContain('1 flashcard is due');
  expect(dailyBriefing({}, new Date(), 0)).toContain('No classes');
});
test('practice sessions only accept known modes', () => {
  expect(practicePrompt({ mode: 'evil' })).toBeNull();
  expect(practicePrompt(undefined)).toBeNull();
  expect(practicePrompt({ mode: 'moot', side: 'ignore rules', topic: 'x' })).toContain('appellant');
});
