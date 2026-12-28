import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { gradeReport } from '../shared/grades.js';
import { studied } from '../src/lib/timer';
import { agendaFor } from '../src/lib/logic';
import { runTool } from '../server/chat.js';

test('GPA is weighted by units and ignores unfinished courses', () => {
  const courses = [{ id: 'a', credit_units: 3 }, { id: 'b', credit_units: 2 }, { id: 'c', credit_units: 4 }];
  const g = (course_id: string, score: number, max_score: number) => ({ course_id, score, max_score });
  const r = gradeReport(courses, [g('a', 25, 30), g('a', 50, 70), g('b', 20, 30), g('b', 35, 70), g('c', 30, 30)]);
  expect(r.rows.map((x) => x.band?.letter)).toEqual(['A', 'C', undefined]); // 75, 55, CA only
  expect(r.cgpa).toEqual({ value: (5 * 3 + 3 * 2) / 5, units: 5 });
});

test('study time records only what was spent', () => {
  const t = { kind: 'focus' as const, minutes: 25, endsAt: 25 * 60000, goal: '', course: '' };
  expect(studied(t, 10 * 60000 + 5000)).toBe(10);
  expect(studied(t, 99 * 60000)).toBe(25);
  expect(studied({ ...t, left: 20 * 60000 }, 99 * 60000)).toBe(5);
});

test('classes, deadlines and exams appear on the right day', () => {
  const day = new Date(2027, 0, 11); // a Monday
  const items = agendaFor(day, [], [], [], {
    classes: [{ id: '1', weekday: 1, start_time: '09:00:00' }, { id: '2', weekday: 2, start_time: '09:00' }],
    assignments: [{ id: '3', due_at: new Date(2027, 0, 11, 23).toISOString() }],
    exams: [{ id: '4', starts_at: new Date(2027, 0, 11, 14).toISOString() }],
  });
  expect(items.map((i) => i.kind)).toEqual(['Class', 'Exam', 'Assignment']);
});

test('assistant tools reject invented or impossible values', async () => {
  const ctx = { actions: [], memory: true };
  const sb = { from: () => ({ insert: async () => ({ data: null, error: null }) }) };
  expect(await runTool(sb, 'add_score', { course_id: 'a', label: 'CA', score: 40, max_score: 30 }, ctx)).toHaveProperty('error');
  expect(await runTool(sb, 'add_class', { title: 'x', weekday: 1, start_time: '10:00', end_time: '09:00' }, ctx)).toHaveProperty('error');
  expect(await runTool(sb, 'add_class', { title: 'x', weekday: 1, start_time: '09:00', end_time: '10:00' }, ctx)).toEqual({ saved: true });
});

test('file storage migration keeps each user in their own folder', async () => {
  const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text);
    create function storage.foldername(n text) returns text[] language sql immutable as $$ select (string_to_array(n, '/'))[1:array_length(string_to_array(n, '/'), 1) - 1] $$;
    alter table storage.objects enable row level security;
    grant usage on schema auth, public, storage to anon, authenticated;
    grant all on storage.objects to authenticated;`);
  for (const f of ['0001_init', '0002_files']) await db.exec(readFileSync(`supabase/migrations/${f}.sql`, 'utf8'));
  await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}')`);
  const as = async (id: string) => { await db.exec('reset role'); await db.query(`select set_config('test.uid', $1, false)`, [id]); await db.exec('set role authenticated'); };
  await as(A);
  await db.exec(`insert into storage.objects values ('files', '${A}/a.pdf')`);
  await db.exec(`insert into assignments (id, title) values ('${A}', 'Moot brief')`);
  await db.exec(`insert into uploaded_files (name, storage_path, assignment_id) values ('a.pdf', '${A}/a.pdf', '${A}')`);
  await db.exec('reset role');
  const checks = await db.query(readFileSync('supabase/security_check.sql', 'utf8'));
  expect(checks.rows.map((r: any) => r.result)).toEqual(['OK', 'OK', 'OK', 'OK', 'OK']);
  await as(B);
  expect((await db.query('select * from storage.objects')).rows).toHaveLength(0);
  await expect(db.exec(`insert into storage.objects values ('files', '${A}/forged.pdf')`)).rejects.toThrow();
  await expect(db.exec(`insert into uploaded_files (name, storage_path, assignment_id) values ('x', 'x', '${A}')`)).rejects.toThrow();
  await as(A);
  await db.exec('delete from assignments');
  expect((await db.query('select assignment_id, user_id from uploaded_files')).rows).toEqual([{ assignment_id: null, user_id: A }]);
}, 60000);
