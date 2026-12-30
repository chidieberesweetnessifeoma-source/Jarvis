import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { rank, chunks } from '../server/brain.js';
import { weakTopics, secondsLeft } from '../shared/exam';
import { makeDocx } from '../shared/docx';
import { extractText } from '../server/extract.js';
import { reminderAt, cvText } from '../src/lib/opportunity';

test('search finds the passage that matches and drops the rest', () => {
  const found = rank('What makes a valid offer?', [{ source: 'Note: Contract', text: 'An offer is a definite promise. Acceptance follows.' }, { source: 'Note: Tort', text: 'Negligence needs a duty of care.' }]);
  expect(found.map((f) => f.source)).toEqual(['Note: Contract']);
  expect(chunks('x'.repeat(4000)).every((c) => c.length <= 1500)).toBe(true);
});
test('weak topics come first and the exam clock never goes below zero', () => {
  expect(weakTopics([{ questions: [{ topic: 'Offer' }, { topic: 'Tort' }], results: [{ score: 18, marks: 20 }, { score: 5, marks: 20 }] }, { questions: [], results: null }])).toEqual([{ topic: 'Tort', percent: 25 }, { topic: 'Offer', percent: 90 }]);
  expect(secondsLeft({ started_at: '2026-01-01T00:00:00Z', minutes: 10 }, Date.parse('2026-01-01T00:04:00Z'))).toBe(360);
  expect(secondsLeft({ started_at: '2026-01-01T00:00:00Z', minutes: 10 }, Date.parse('2026-01-02T00:00:00Z'))).toBe(0);
});
test('the Word export can be read back', () => {
  const text = extractText('docx', Buffer.from(makeDocx(cvText({ name: 'Ada <A&B>', skills: 'Research' }))));
  expect(text).toContain('Ada <A&B>');
  expect(text).toContain('Research');
});
test('deadline reminders are never in the past', () => {
  const now = new Date('2026-06-10T12:00:00');
  expect(new Date(reminderAt('2026-06-20', 'Saved', now)!).getDate()).toBe(17);
  expect(new Date(reminderAt('2026-06-11', 'Saved', now)!) > now).toBe(true);
  expect(reminderAt('2026-06-01', 'Saved', now)).toBeNull();
  expect(reminderAt('2026-06-20', 'Applied', now)).toBeNull();
});
test('the new tables are private to their owner', async () => {
  const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated;
    create schema auth; create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;`);
  await db.exec(readFileSync('supabase/migrations/0001_init.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/0007_major.sql', 'utf8'));
  await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}'); select set_config('test.uid', '${A}', false); set role authenticated;
    insert into writings (title) values ('Mine'); insert into opportunities (title) values ('Grant');
    insert into mock_exams (title, minutes, questions) values ('P', 30, '[]');`);
  const file = ((await db.query(`insert into uploaded_files (name, storage_path, mime_type, size_bytes) values ('a.txt', '${A}/a', 'text/plain', 1) returning id`)).rows[0] as any).id;
  await db.exec(`insert into file_texts (file_id, body) values ('${file}', 'x')`);
  await expect(db.query(`insert into opportunities (title, url) values ('bad', 'javascript:alert(1)')`)).rejects.toThrow();
  await db.exec(`select set_config('test.uid', '${B}', false)`);
  for (const t of ['writings', 'opportunities', 'mock_exams', 'file_texts']) expect((await db.query(`select * from ${t}`)).rows).toHaveLength(0);
  await expect(db.query(`insert into file_texts (file_id, body) values ('${file}', 'steal')`)).rejects.toThrow();
  await db.exec(`select set_config('test.uid', '${A}', false); delete from uploaded_files`);
  expect((await db.query('select * from file_texts')).rows).toHaveLength(0);
}, 60000);
