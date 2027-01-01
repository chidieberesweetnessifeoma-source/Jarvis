import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { obey } from '../server/shortcut.js';
import { road } from '../shared/road';

const brief = { timezone: 'Africa/Lagos', classes: ['09:00 Contract'], due: [], reminders: [], exams: [] };
test('Siri orders are saved, briefed or refused honestly', async () => {
  const calls: string[] = [];
  const rpc = async (a: string) => { calls.push(a); return a === 'brief' ? brief : { ok: true, when: 'Fri 01 Jan, 18:00' }; };
  const ai = (o: object) => async () => JSON.stringify(o);
  expect(await obey('remind me', rpc, ai({ action: 'add_reminder', title: 'Read', at: '2027-01-01T18:00:00+01:00' }))).toBe('Saved reminder: Read, Fri 01 Jan, 18:00.');
  expect(await obey('my day', rpc, ai({ action: 'brief' }))).toBe('Classes today: 09:00 Contract.');
  expect(await obey('delete all', rpc, ai({ action: 'delete_all', answer: 'Open JARVIS for that.' }))).toBe('Open JARVIS for that.');
  expect(calls).not.toContain('delete_all');
  expect(await obey('x', async () => ({ error: 'key' }), ai({}))).toContain('not valid');
});
test('points come from recorded work only', () => {
  const r = road({ tasks: [{ completed_at: 'x' }, { completed_at: null }], study_sessions: [{ minutes: 60 }] });
  expect(r.total).toBe(40);
  expect(r.level).toBe(1);
});
test('a Siri key can add for its owner and nothing more; vivas stay off until asked for', async () => {
  const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
  const key = 'k'.repeat(43), hash = createHash('sha256').update(key).digest('hex');
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated;
    create schema auth; create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    create schema net; create table net.calls (body jsonb);
    create function net.http_post(url text, headers jsonb, body jsonb) returns bigint language sql as $$ insert into net.calls values (body) returning 1::bigint $$;
    create schema cron; create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ select 1::bigint $$;`);
  for (const f of ['0001_init', '0003_alerts', '0011_anywhere']) await db.exec(readFileSync(`supabase/migrations/${f}.sql`, 'utf8').replace(/create extension[^;]*;/g, ''));
  await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}');
    select set_config('test.uid', '${A}', false); set role authenticated;
    insert into device_keys (key_hash, timezone) values ('${hash}', 'Africa/Lagos');
    select set_config('test.uid', '', false); set role anon`);
  const call = async (k: string, action: string, args = {}) => ((await db.query('select public.shortcut_do($1, $2, $3) r', [k, action, JSON.stringify(args)])).rows[0] as any).r;
  expect((await call('wrong', 'brief')).error).toBe('key');
  expect((await call(key, 'add_task', { title: 'Read offer' })).ok).toBe(true);
  expect((await call(key, 'add_reminder', { title: 'x', at: 'soon-ish' })).error).toBe('time');
  expect((await call(key, 'add_event', { title: 'Class', at: '2027-01-02T09:00:00' })).when).toContain('09:00');
  expect((await call(key, 'delete_task', { title: 'x' })).error).toBe('request');
  expect((await call(key, 'brief')).timezone).toBe('Africa/Lagos');
  await expect(db.query('select * from tasks')).rejects.toThrow(/permission denied/);
  await db.exec('reset role');
  expect((await db.query('select user_id from tasks')).rows).toEqual([{ user_id: A }]);

  const hour = Number(((await db.query(`select extract(hour from now() at time zone 'UTC')::int h`)).rows[0] as any).h);
  await db.exec(`insert into private.alert_config (url, secret) values ('https://x.app/api/alert-send', 'abcdefghijklmnopqrstuvwxyz');
    insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ('${A}', 'https://web.push.apple.com/a', 'p', 'k');
    insert into preferences (user_id, settings) values ('${A}', '{}') on conflict (user_id) do update set settings = excluded.settings`);
  const run = async () => ((await db.query('select private.send_vivas() n')).rows[0] as any).n;
  expect(await run()).toBe(0);
  await db.exec(`update preferences set settings = '{"vivaPerDay": 5, "vivaFrom": ${hour}, "vivaTo": ${hour + 1}}'`);
  let sent = 0;
  for (let i = 0; i < 100; i++) sent += await run();
  expect(sent).toBe(1); // at least 45 minutes apart
  expect(((await db.query(`select body->>'url' u from net.calls`)).rows[0] as any).u).toBe('/#/viva');
}, 60000);
