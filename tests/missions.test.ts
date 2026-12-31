import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { cleanBoard } from '../shared/board';
import { universe } from '../shared/universe';
import { practicePrompt } from '../server/voice.js';

test('the board drops broken links and puts causes above effects', () => {
  const b = cleanBoard({ title: 'T', nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'a', label: 'dup' }], links: [{ from: 'a', to: 'b' }, { from: 'a', to: 'zz' }, { from: 'b', to: 'a' }] })!;
  expect(b.rows.flat()).toHaveLength(2);
  expect(b.links).toHaveLength(2); // a loop does not hang
  expect(cleanBoard({ nodes: [] })).toBeNull();
});
test('the universe finds cases and statutes and links them', () => {
  const u = universe([{ source: 'Note: x', topic: 'Contract', text: 'In Carlill v Carbolic Smoke Ball Co the court held. See the Sale of Goods Act 1893.' }]);
  expect(u.nodes.map((n) => n.label)).toEqual(expect.arrayContaining(['Contract', 'Carlill v Carbolic Smoke Ball Co', 'Sale of Goods Act 1893']));
  expect(u.links).toHaveLength(3);
});
test('the classroom and camera have their own voice roles', () => {
  expect(practicePrompt({ mode: 'class', topic: 'Equity' })).toContain('draw_board');
  expect(practicePrompt({ mode: 'sight' })).toContain('camera');
});
test('a mission runs four steps, then tells only its owner', async () => {
  const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated;
    create schema auth; create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    create schema net; create table net.calls (id bigserial, url text, body jsonb); create table net._http_response (id bigint, status_code int, content text);
    create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int default 0) returns bigint language sql as $$ insert into net.calls (url, body) values (url, body) returning id $$;
    create schema cron; create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ select 1::bigint $$;`);
  for (const f of ['0001_init', '0003_alerts', '0007_major', '0010_missions']) {
    if (f === '0007_major') { await db.exec(`create table public.case_briefs (user_id uuid, name text, topic text, issue text, holding text, reasoning text)`); continue; }
    await db.exec(readFileSync(`supabase/migrations/${f}.sql`, 'utf8').replace(/create extension[^;]*;/g, ''));
  }
  await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}');
    insert into private.alert_config (url, secret) values ('https://x.app/api/alert-send', 'abcdefghijklmnopqrstuvwxyz');
    insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ('${A}', 'https://web.push.apple.com/a', 'p', 'k');
    insert into notes (user_id, title, body, tags) values ('${A}', 'Offer', 'mine', '{}'), ('${A}', 'Secret', 'hidden', '{Private}'), ('${B}', 'Other', 'theirs', '{}');
    insert into missions (user_id, goal) values ('${A}', 'Pass contract')`);
  const run = () => db.query('select private.run_missions()');
  const answer = (status: number, body: object) => db.query(`insert into net._http_response select max(id), ${status}, $1 from net.calls where url like '%mission-run'`, [JSON.stringify(body)]);
  await run();
  const first = (await db.query(`select url, body from net.calls`)).rows[0] as any;
  expect(first.url).toBe('https://x.app/api/mission-run');
  expect(first.body.material).toContain('mine');
  expect(first.body.material).not.toMatch(/hidden|theirs/);
  await run(); // still waiting: nothing is sent twice
  expect((await db.query('select * from net.calls')).rows).toHaveLength(1);
  await answer(502, { error: 'This step failed.' }); await run(); // a failure
  await db.exec('update missions set retry_after = null'); await run(); // then the retry
  for (let i = 0; i < 4; i++) { await answer(200, { result: `r${i}` }); await run(); await run(); }
  const m = (await db.query('select * from missions')).rows[0] as any;
  expect(m.status).toBe('Ready');
  expect(m.results).toEqual({ gaps: 'r0', pack: 'r1', cards: 'r2', mock: 'r3' });
  expect((await db.query(`select body->>'title' t from net.calls where url like '%alert-send'`)).rows).toEqual([{ t: 'Mission complete' }]);
  await db.exec(`select set_config('test.uid', '${B}', false); set role authenticated`);
  expect((await db.query('select * from missions')).rows).toHaveLength(0);
  await expect(db.query('select * from private.mission_calls')).rejects.toThrow(/permission denied/);
}, 60000);
