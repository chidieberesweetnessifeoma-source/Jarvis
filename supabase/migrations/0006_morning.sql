-- PROJECT JARVIS: daily morning briefing alert. Run once in Supabase > SQL Editor, after 0003. Safe to run again.
create table if not exists private.sent_briefs (subscription_id uuid not null references public.push_subscriptions(id) on delete cascade, day date not null, hour int not null, primary key (subscription_id, day, hour));

create or replace function private.send_morning_briefs() returns int language plpgsql security definer set search_path = '' as $$
declare s record; c record; local_now timestamp; d date; tz text; wanted int; h text; classes text; due text; exams text; other text; body text; n int := 0;
begin
  select * into c from private.alert_config;
  if not found then return 0; end if;
  for s in select p.*, pr.settings from public.push_subscriptions p left join public.preferences pr on pr.user_id = p.user_id loop
    h := s.settings->>'briefHour';
    wanted := case when h ~ '^-?[0-9]{1,2}$' then h::int else 7 end;
    tz := coalesce((select name from pg_catalog.pg_timezone_names where name = s.timezone), 'UTC');
    local_now := now() at time zone tz;
    d := local_now::date;
    if extract(hour from local_now)::int <> wanted then continue; end if;
    insert into private.sent_briefs values (s.id, d, wanted) on conflict do nothing;
    if not found then continue; end if;

    select string_agg(title || ' ' || to_char(start_time, 'HH24:MI'), ', ' order by start_time) into classes
      from public.timetable_events where user_id = s.user_id and weekday = extract(dow from d)::int;
    select string_agg(label, ', ' order by at desc) into due from (
      select title || case when (due_at at time zone tz)::date < d then ' (overdue)' when (due_at at time zone tz)::date = d then ' (today)' else ' (tomorrow)' end as label, due_at as at
        from public.assignments where user_id = s.user_id and completed_at is null and (due_at at time zone tz)::date <= d + 1
      union all
      select title || case when (due_at at time zone tz)::date < d then ' (overdue)' else ' (today)' end, due_at
        from public.tasks where user_id = s.user_id and completed_at is null and (due_at at time zone tz)::date <= d
    ) x;
    select string_agg(title || ' ' || to_char(starts_at at time zone tz, 'Dy DD Mon'), ', ' order by starts_at) into exams
      from public.examinations where user_id = s.user_id and (starts_at at time zone tz)::date between d and d + 7;
    select string_agg(title || ' ' || to_char(at at time zone tz, 'HH24:MI'), ', ' order by at) into other from (
      select title, starts_at as at from public.calendar_events where user_id = s.user_id and (starts_at at time zone tz)::date = d
      union all select title, remind_at from public.reminders where user_id = s.user_id and not done and (remind_at at time zone tz)::date = d
    ) y;

    -- Deadlines come first because long messages are cut off on the lock screen.
    body := coalesce(nullif(concat_ws('. ', 'Due: ' || due, 'Exams: ' || exams, 'Classes: ' || classes, 'Also: ' || other), ''), 'Nothing is due and no classes are saved for today.');
    perform net.http_post(
      url := c.url,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-alert-secret', c.secret),
      body := jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'title', 'Your day, ' || to_char(d, 'Dy DD Mon'), 'body', left(body, 400)));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function private.send_morning_briefs() from public;

select cron.schedule('jarvis-morning', '*/5 * * * *', 'select private.send_morning_briefs()');
select 'Morning briefing is scheduled' as result;
