import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, expect, test } from 'vitest';

const db = new PGlite();
const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const as = async (id: string | null) => {
  await db.exec('reset role');
  await db.query(`select set_config('test.uid', $1, false)`, [id ?? '']);
  await db.exec(`set role ${id ? 'authenticated' : 'anon'}`);
};

beforeAll(async () => {
  // Minimal stand-in for the parts Supabase provides.
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;`);
  await db.exec(readFileSync('supabase/migrations/0001_init.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/0004_study.sql', 'utf8'));
  await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}')`);
}, 60000);

test('all 28 tables have row level security', async () => {
  const r = await db.query(`select count(*)::int n from pg_tables where schemaname='public' and rowsecurity`);
  expect((r.rows[0] as any).n).toBe(28);
});

test('a user cannot read, change or forge another user\'s rows', async () => {
  await as(A);
  await db.exec(`insert into tasks (title) values ('A secret')`);
  await db.exec(`insert into courses (id, title) values ('${A}', 'Law')`);
  await as(B);
  expect((await db.query('select * from tasks')).rows).toHaveLength(0);
  expect((await db.query(`update tasks set title='x' returning id`)).rows).toHaveLength(0);
  expect((await db.query(`delete from tasks returning id`)).rows).toHaveLength(0);
  await expect(db.exec(`insert into tasks (user_id, title) values ('${A}', 'forged')`)).rejects.toThrow();
  await expect(db.exec(`insert into assignments (course_id, title) values ('${A}', 'attach to A')`)).rejects.toThrow();
});

test('study tools are private to their owner', async () => {
  await as(A);
  await db.exec(`insert into examinations (id, title) values ('${A}', 'Contract')`);
  await db.exec(`insert into study_blocks (exam_id, topic, day, minutes) values ('${A}', 'Offer', '2027-01-01', 30)`);
  await db.exec(`insert into flashcards (deck, front, back) values ('d', 'q', 'a')`);
  await db.exec(`insert into case_briefs (name) values ('X v Y')`);
  await as(B);
  for (const t of ['study_blocks', 'flashcards', 'case_briefs']) expect((await db.query(`select * from ${t}`)).rows).toHaveLength(0);
  await expect(db.exec(`insert into study_blocks (exam_id, topic, day, minutes) values ('${A}', 'x', '2027-01-01', 30)`)).rejects.toThrow();
  await as(null);
  await expect(db.query('select * from flashcards')).rejects.toThrow(/permission denied/);
});

test('signed-out visitors get nothing', async () => {
  await as(null);
  await expect(db.query('select * from tasks')).rejects.toThrow(/permission denied/);
  await expect(db.query('select delete_own_account()')).rejects.toThrow(/permission denied/);
});

test('deleting an account removes only that user', async () => {
  await as(B);
  await db.exec('select delete_own_account()');
  await db.exec('reset role');
  expect((await db.query('select * from auth.users')).rows).toHaveLength(1);
  expect((await db.query('select * from tasks')).rows).toHaveLength(1);
});
