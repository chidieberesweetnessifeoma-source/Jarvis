import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import * as webpush from 'web-push';
import { isPushService } from '../server/push.js';
import { makeKeys } from '../src/lib/push';

test('keys made in the browser are accepted by the push library', async () => {
  const k = await makeKeys();
  expect(() => webpush.setVapidDetails('https://x.app', k.VAPID_PUBLIC_KEY, k.VAPID_PRIVATE_KEY)).not.toThrow();
});

test('only real push services are contacted', () => {
  expect(isPushService('https://web.push.apple.com/abc')).toBe(true);
  expect(isPushService('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
  expect(isPushService('https://push.apple.com.evil.test/a')).toBe(false);
  expect(isPushService('http://web.push.apple.com/a')).toBe(false);
});

test('the schedule sends each due item once, to its owner only', async () => {
  const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
  const db = new PGlite();
  // Stand-ins for Supabase sign-in, the scheduler and outgoing web requests.
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    create schema net; create table net.calls (url text, headers jsonb, body jsonb);
    create function net.http_post(url text, headers jsonb, body jsonb) returns bigint language sql as $$ insert into net.calls values (url, headers, body) returning 1::bigint $$;
    create schema cron; create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ select 1::bigint $$;`);
  await db.exec(readFileSync('supabase/migrations/0001_init.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/0003_alerts.sql', 'utf8').replace(/create extension[^;]*;/g, ''));
  await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}');
    insert into private.alert_config (url, secret) values ('https://x.app/api/alert-send', 'abcdefghijklmnopqrstuvwxyz');
    insert into push_subscriptions (user_id, endpoint, p256dh, auth, timezone) values ('${A}', 'https://web.push.apple.com/a', 'p', 'k', 'Africa/Lagos');
    insert into reminders (user_id, title, remind_at) values ('${A}', 'Call home', now() - interval '1 minute'), ('${A}', 'Later', now() + interval '2 hours'),
      ('${A}', 'Stale', now() - interval '3 hours'), ('${B}', 'Not mine', now());
    insert into assignments (user_id, title, due_at) values ('${A}', 'Moot brief', now() + interval '23 hours 30 minutes');`);
  const run = async () => (await db.query('select private.send_due_alerts() n')).rows[0] as any;
  expect((await run()).n).toBe(2);
  expect((await run()).n).toBe(0);
  const calls = (await db.query(`select body->>'title' t from net.calls order by 1`)).rows.map((r: any) => r.t);
  expect(calls).toEqual(['Assignment due: Moot brief', 'Reminder: Call home']);
  await db.exec(`select set_config('test.uid', '${B}', false); set role authenticated;`);
  expect((await db.query('select * from push_subscriptions')).rows).toHaveLength(0);
  await expect(db.query('select * from private.alert_config')).rejects.toThrow(/permission denied/);
  await expect(db.query('select private.send_due_alerts()')).rejects.toThrow(/permission denied/);
}, 60000);

test('the morning briefing goes once per day, with only the owner\'s items', async () => {
  const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    create schema net; create table net.calls (url text, headers jsonb, body jsonb);
    create function net.http_post(url text, headers jsonb, body jsonb) returns bigint language sql as $$ insert into net.calls values (url, headers, body) returning 1::bigint $$;
    create schema cron; create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ select 1::bigint $$;`);
  await db.exec(readFileSync('supabase/migrations/0001_init.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/0003_alerts.sql', 'utf8').replace(/create extension[^;]*;/g, ''));
  const sql = readFileSync('supabase/migrations/0006_morning.sql', 'utf8');
  await db.exec(sql); await db.exec(sql); // safe to run again
  const hour = Number(((await db.query(`select extract(hour from now() at time zone 'Africa/Lagos')::int h`)).rows[0] as any).h);
  await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}');
    insert into private.alert_config (url, secret) values ('https://x.app/api/alert-send', 'abcdefghijklmnopqrstuvwxyz');
    insert into push_subscriptions (user_id, endpoint, p256dh, auth, timezone) values ('${A}', 'https://web.push.apple.com/a', 'p', 'k', 'Africa/Lagos');
    insert into preferences (user_id, settings) values ('${A}', '{"briefHour": ${hour}}') on conflict (user_id) do update set settings = excluded.settings;
    insert into assignments (user_id, title, due_at) values ('${A}', 'Moot brief', now()), ('${B}', 'Not mine', now());
    insert into timetable_events (user_id, title, weekday, start_time, end_time) values ('${A}', 'Contract', extract(dow from now() at time zone 'Africa/Lagos')::int, '08:00', '10:00');`);
  const run = async () => ((await db.query('select private.send_morning_briefs() n')).rows[0] as any).n;
  expect(await run()).toBe(1);
  expect(await run()).toBe(0);
  const body = ((await db.query(`select body->>'body' b from net.calls`)).rows[0] as any).b;
  expect(body).toContain('Moot brief (today)');
  expect(body).toContain('Classes: Contract 08:00');
  expect(body).not.toContain('Not mine');
  await db.exec(`update preferences set settings = '{"briefHour": -1}'; delete from private.sent_briefs;`);
  expect(await run()).toBe(0);
}, 60000);
