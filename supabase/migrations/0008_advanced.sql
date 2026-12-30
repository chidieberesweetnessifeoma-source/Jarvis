-- PROJECT JARVIS: Mastery Engine, Lecture Intelligence and Guardian Mode. Run once in Supabase > SQL Editor, after 0003.
create table public.mastery_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  topic text not null check (char_length(topic) between 1 and 120),
  score numeric not null check (score >= 0),
  marks numeric not null check (marks > 0 and score <= marks),
  source text not null default 'tutor'
);

create table public.lectures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  title text not null check (char_length(title) between 1 and 200),
  transcript text not null default '' check (char_length(transcript) <= 200000),
  notes text not null default '' check (char_length(notes) <= 40000)
);

do $$
declare t text;
begin
  foreach t in array array['mastery_log','lectures'] loop
    execute format('create index on public.%I (user_id)', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy own_rows on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Guardian Mode: an evening check-in every day and a weekly report on Sundays.
create table if not exists private.sent_checkins (subscription_id uuid not null references public.push_subscriptions(id) on delete cascade, day date not null, hour int not null, primary key (subscription_id, day, hour));

create or replace function private.send_checkins() returns int language plpgsql security definer set search_path = '' as $$
declare s record; c record; local_now timestamp; d date; tz text; wanted int; h text; done int; late int; soon int; mins int; finished int; heading text; body text; n int := 0;
begin
  select * into c from private.alert_config;
  if not found then return 0; end if;
  for s in select p.*, pr.settings from public.push_subscriptions p left join public.preferences pr on pr.user_id = p.user_id loop
    h := s.settings->>'eveningHour';
    wanted := case when h ~ '^-?[0-9]{1,2}$' then h::int else 19 end;
    tz := coalesce((select name from pg_catalog.pg_timezone_names where name = s.timezone), 'UTC');
    local_now := now() at time zone tz;
    d := local_now::date;
    if extract(hour from local_now)::int <> wanted then continue; end if;
    insert into private.sent_checkins values (s.id, d, wanted) on conflict do nothing;
    if not found then continue; end if;

    select count(*) into done from public.tasks where user_id = s.user_id and (completed_at at time zone tz)::date = d;
    select count(*) into late from (
      select 1 from public.tasks where user_id = s.user_id and completed_at is null and due_at < now()
      union all select 1 from public.assignments where user_id = s.user_id and completed_at is null and due_at < now()) x;
    select count(*) into soon from public.examinations where user_id = s.user_id and (starts_at at time zone tz)::date between d and d + 7;

    if extract(dow from d)::int = 0 then
      select coalesce(sum(minutes), 0) into mins from public.study_sessions where user_id = s.user_id and started_at > now() - interval '7 days';
      select count(*) into finished from public.tasks where user_id = s.user_id and completed_at > now() - interval '7 days';
      heading := 'Your week';
      body := format('Studied %s h %s min. Tasks finished: %s. Overdue: %s. Exams in the next 7 days: %s.', mins / 60, mins % 60, finished, late, soon);
    else
      heading := 'Evening check-in';
      body := format('Tasks finished today: %s. Overdue: %s. Exams in the next 7 days: %s. Open Guardian to adjust your plan.', done, late, soon);
    end if;
    perform net.http_post(
      url := c.url,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-alert-secret', c.secret),
      body := jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'title', heading, 'body', body));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function private.send_checkins() from public;

select cron.schedule('jarvis-checkin', '*/5 * * * *', 'select private.send_checkins()');
notify pgrst, 'reload schema';
select 'Advanced features are ready' as result;
