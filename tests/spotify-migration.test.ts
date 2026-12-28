import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, test } from 'vitest';

const db = new PGlite();
const user = '00000000-0000-0000-0000-000000000001';
beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    insert into auth.users values ('${user}');
  `);
  await db.exec(readFileSync('supabase/migrations/0004_spotify.sql', 'utf8'));
}, 60000);
afterAll(() => db.close());

test('only the service role can access Spotify credentials and OAuth states', async () => {
  await db.exec(`set role service_role;
    insert into spotify_connections (user_id, encrypted_tokens) values ('${user}', 'ciphertext');
    insert into spotify_oauth_states values ('hash', '${user}', now() + interval '10 minutes');
    reset role;
    select set_config('test.uid', '${user}', false);
    set role authenticated;`);
  await expect(db.query('select * from spotify_connections')).rejects.toThrow(/permission denied/);
  await expect(db.query('select * from spotify_oauth_states')).rejects.toThrow(/permission denied/);
  await expect(db.exec(`insert into spotify_connections (user_id, encrypted_tokens) values ('${user}', 'forged')`)).rejects.toThrow(/permission denied/);
  await db.exec('reset role; set role anon');
  await expect(db.query('select * from spotify_connections')).rejects.toThrow(/permission denied/);
  await db.exec('reset role');
});

test('account deletion cascades to Spotify storage', async () => {
  await db.exec(`delete from auth.users where id = '${user}'`);
  expect((await db.query('select * from spotify_connections')).rows).toHaveLength(0);
  expect((await db.query('select * from spotify_oauth_states')).rows).toHaveLength(0);
});
