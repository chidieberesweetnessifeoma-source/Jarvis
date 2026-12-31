-- PROJECT JARVIS: Mission Mode and Past Question Analyser. Run once in Supabase > SQL Editor, after 0003.
create table public.missions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  goal text not null check (char_length(goal) between 3 and 400),
  status text not null default 'Queued' check (status in ('Queued','Working','Ready','Failed')),
  stage int not null default 0 check (stage between 0 and 4),
  attempts int not null default 0,
  results jsonb not null default '{}',
  error text,
  retry_after timestamptz
);
create table public.past_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  title text not null check (char_length(title) between 1 and 200),
  report jsonb not null check (pg_column_size(report) < 200000)
);
do $$
declare t text;
begin
  foreach t in array array['missions','past_reports'] loop
    execute format('create index on public.%I (user_id)', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy own_rows on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Which web request belongs to which mission. Kept out of reach of the app so no one can point a mission at another's reply.
create table private.mission_calls (mission_id uuid primary key references public.missions(id) on delete cascade, user_id uuid not null, request_id bigint not null, sent_at timestamptz not null default now());
-- Every request made, so deleting and re-adding missions cannot run up the free AI allowance.
create table private.mission_log (user_id uuid not null references auth.users(id) on delete cascade, sent_at timestamptz not null default now());

create or replace function private.run_missions() returns int language plpgsql security definer set search_path = '' as $$
declare m record; k record; r record; c record; s record; names text[] := array['gaps','pack','cards','mock'];
  material text; answer jsonb; req bigint; n int := 0; done boolean; why text;
begin
  select * into c from private.alert_config;
  if not found then return 0; end if;
  for m in select * from public.missions where status in ('Queued','Working') and stage < 4 order by created_at for update skip locked loop
    done := false;
    select * into k from private.mission_calls where mission_id = m.id;
    if not found then
      if exists (select 1 from private.mission_calls where user_id = m.user_id) then continue; end if;
      if m.retry_after > now() then continue; end if;
      if (select count(*) from private.mission_log where user_id = m.user_id and sent_at > now() - interval '24 hours') >= 30 then
        update public.missions set error = 'Today''s mission allowance is used up. It carries on tomorrow.' where id = m.id;
        continue;
      end if;
      -- Notes and cases get their own space, so long notes cannot push the cases out. Blank lines are closed up to keep each piece whole.
      select left(coalesce((select string_agg(piece, E'\n\n') from
          (select 'Note: ' || title || E'\n' || regexp_replace(left(coalesce(body, ''), 2500), '\n\s*\n', E'\n', 'g') as piece from public.notes
            where user_id = m.user_id and not exists (select 1 from unnest(tags) g where lower(g) = 'private') order by created_at desc limit 40) x), ''), 40000)
        || E'\n\n' || left(coalesce((select string_agg(piece, E'\n\n') from
          (select 'Case: ' || name || E'\n' || regexp_replace(left(concat_ws(E'\n', topic, issue, holding, reasoning), 1500), '\n\s*\n', E'\n', 'g') as piece
            from public.case_briefs where user_id = m.user_id limit 60) y), ''), 20000) into material;
      select net.http_post(
        url := regexp_replace(c.url, '/api/.*$', '/api/mission-run'),
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-alert-secret', c.secret),
        body := jsonb_build_object('stage', names[m.stage + 1], 'goal', m.goal, 'material', material, 'pack', m.results->>'pack'),
        timeout_milliseconds := 75000) into req;
      insert into private.mission_calls (mission_id, user_id, request_id) values (m.id, m.user_id, req);
      insert into private.mission_log (user_id) values (m.user_id);
      update public.missions set status = 'Working' where id = m.id;
      n := n + 1;
      continue;
    end if;

    select status_code, content into r from net._http_response where id = k.request_id;
    if not found and k.sent_at > now() - interval '5 minutes' then continue; end if;
    answer := null; why := 'The server did not answer in time.';
    if r.status_code is not null then
      begin
        answer := (r.content::jsonb) -> 'result';
        why := coalesce((r.content::jsonb) ->> 'error', 'The step failed (code ' || r.status_code || ').');
      exception when others then why := 'The step failed (code ' || r.status_code || ').'; end;
      if r.status_code <> 200 then answer := null; end if;
    end if;
    delete from private.mission_calls where mission_id = m.id;
    if answer is not null then
      update public.missions set results = results || jsonb_build_object(names[stage + 1], answer), stage = stage + 1, attempts = 0, error = null,
        status = case when stage = 3 then 'Ready' else 'Working' end where id = m.id;
      done := m.stage = 3;
    else
      -- A used-up AI allowance is not the mission's fault: wait longer and do not count it.
      if why = 'The free AI limit was reached.' then
        update public.missions set error = why || ' Trying again in 30 minutes.', retry_after = now() + interval '30 minutes' where id = m.id;
        done := false;
      else
        update public.missions set attempts = attempts + 1, error = why, retry_after = now() + interval '2 minutes', status = case when attempts >= 2 then 'Failed' else 'Working' end where id = m.id;
        done := m.attempts >= 2;
      end if;
    end if;
    if done then
      for s in select * from public.push_subscriptions where user_id = m.user_id loop
        perform net.http_post(url := c.url,
          headers := jsonb_build_object('Content-Type', 'application/json', 'x-alert-secret', c.secret),
          body := jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
            'title', case when answer is not null then 'Mission complete' else 'Mission stopped' end, 'body', m.goal));
      end loop;
    end if;
  end loop;
  return n;
end $$;
revoke all on function private.run_missions() from public;

select cron.schedule('jarvis-missions', '* * * * *', 'select private.run_missions()');
notify pgrst, 'reload schema';
select 'Mission Mode is ready' as result;
