import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { finalScore, standing } from '../shared/firm';
import { practicePrompt } from '../server/voice.js';

test('late work loses one mark and never goes below zero', () => {
  const now = new Date('2026-06-10T00:00:00Z');
  expect(finalScore(7, '2026-06-11T00:00:00Z', now)).toBe(7);
  expect(finalScore(7, '2026-06-09T00:00:00Z', now)).toBe(6);
  expect(finalScore(0, '2026-06-09T00:00:00Z', now)).toBe(0);
});
test('promotion needs both closed matters and a good average', () => {
  const matter = (score: number) => ({ status: 'Closed', steps: [{ score }, { score }] });
  expect(standing([]).rank).toBe('Trainee');
  expect(standing([matter(6)]).rank).toBe('Junior Associate');
  expect(standing([matter(3), matter(3), matter(3)]).rank).toBe('Trainee');
  expect(standing([matter(7), matter(7), matter(7)]).rank).toBe('Associate');
});
test('the client interview has its own voice role', () => {
  expect(practicePrompt({ mode: 'client', topic: 'You are Mrs Eze.' })).toContain('fictional client');
});
test('matters are private to their owner', async () => {
  const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated;
    create schema auth; create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;`);
  await db.exec(readFileSync('supabase/migrations/0009_firm.sql', 'utf8'));
  await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}'); select set_config('test.uid', '${A}', false); set role authenticated;
    insert into firm_matters (title) values ('Mine'); select set_config('test.uid', '${B}', false)`);
  expect((await db.query('select * from firm_matters')).rows).toHaveLength(0);
}, 60000);
