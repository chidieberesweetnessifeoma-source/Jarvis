-- PROJECT JARVIS: alerts while the app is closed. Run once in Supabase > SQL Editor, after 0002.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  endpoint text not null unique, p256dh text not null, auth text not null, timezone text not null default 'UTC'
);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
create policy own_rows on public.push_subscriptions for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Not reachable from the app or its keys.
create schema if not exists private;
create table private.alert_config (id boolean primary key default true check (id), url text not null, secret text not null check (char_length(secret) >= 20));
create table private.sent_alerts (user_id uuid not null references auth.users(id) on delete cascade, item_id uuid not null, due timestamptz not null, primary key (item_id, due));

create or replace function private.send_due_alerts() returns int language plpgsql security definer set search_path = '' as $$
declare a record; s record; c record; n int := 0;
begin
  select * into c from private.alert_config;
  if not found then return 0; end if;
  for a in
    with items(user_id, item_id, due, lead, heading, title) as (
      select user_id, id, remind_at, interval '0', 'Reminder', title from public.reminders where not done
      union all select user_id, id, remind_at, interval '0', 'Task reminder', title from public.tasks where completed_at is null
      union all select user_id, id, starts_at, interval '30 minutes', 'Event soon', title from public.calendar_events
      union all select user_id, id, due_at, interval '24 hours', 'Assignment due', title from public.assignments where completed_at is null
      union all select user_id, id, starts_at, interval '24 hours', 'Exam coming', title from public.examinations
    )
    -- Due now; anything more than an hour late is skipped so old items do not flood the device.
    select * from items i where i.due is not null and i.due - i.lead <= now() and i.due - i.lead > now() - interval '1 hour'
      and exists (select 1 from public.push_subscriptions p where p.user_id = i.user_id)
      and not exists (select 1 from private.sent_alerts x where x.item_id = i.item_id and x.due = i.due)
  loop
    insert into private.sent_alerts values (a.user_id, a.item_id, a.due);
    for s in select * from public.push_subscriptions where user_id = a.user_id loop
      perform net.http_post(
        url := c.url,
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-alert-secret', c.secret),
        body := jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'title', a.heading || ': ' || a.title,
          'body', to_char(a.due at time zone coalesce((select name from pg_catalog.pg_timezone_names where name = s.timezone), 'UTC'), 'Dy DD Mon, HH24:MI')));
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function private.send_due_alerts() from public;

select cron.schedule('jarvis-alerts', '* * * * *', 'select private.send_due_alerts()');
select 'Alerts are scheduled' as result;
