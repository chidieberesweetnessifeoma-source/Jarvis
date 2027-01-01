-- PROJECT JARVIS: call JARVIS with Siri, Surprise Viva, Contract War Room and Mistake Autopsy. Run once in Supabase > SQL Editor, after 0003.
create table public.device_keys (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  key_hash text not null unique check (char_length(key_hash) = 64), -- only a fingerprint; the key itself is never stored
  timezone text not null default 'UTC',
  day date, uses int not null default 0
);
alter table public.device_keys enable row level security;
create policy own_rows on public.device_keys for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.device_keys from anon, authenticated;
grant select, delete on public.device_keys to authenticated;
grant insert (user_id, key_hash, timezone) on public.device_keys to authenticated;

create table public.saved_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('contract','autopsy')),
  title text not null check (char_length(title) between 1 and 200),
  report jsonb not null check (pg_column_size(report) < 200000)
);
create index on public.saved_reports (user_id);
alter table public.saved_reports enable row level security;
create policy own_rows on public.saved_reports for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.saved_reports from anon;
grant select, insert, update, delete on public.saved_reports to authenticated;

-- The only thing a Siri key can do: read today's items, or add a task, reminder, note or event. It cannot change or delete anything.
create or replace function public.shortcut_do(p_key text, p_action text, p_args jsonb default '{}') returns jsonb language plpgsql security definer set search_path = '' as $$
declare k record; title text := left(trim(coalesce(p_args->>'title', '')), 200); at timestamptz; tz text;
begin
  select * into k from public.device_keys where key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') for update;
  if not found then return jsonb_build_object('error', 'key'); end if;
  if k.day = current_date and k.uses >= 150 then return jsonb_build_object('error', 'limit'); end if;
  update public.device_keys set uses = case when day = current_date then uses + 1 else 1 end, day = current_date where user_id = k.user_id;
  tz := coalesce((select name from pg_catalog.pg_timezone_names where name = k.timezone), 'UTC');

  if p_action = 'brief' then
    return jsonb_build_object('timezone', tz,
      'classes', (select coalesce(jsonb_agg(to_char(t.start_time, 'HH24:MI') || ' ' || t.title order by t.start_time), '[]') from public.timetable_events t where t.user_id = k.user_id and t.weekday = extract(dow from now() at time zone tz)::int),
      'due', (select coalesce(jsonb_agg(x.title), '[]') from (select a.title from public.tasks a where a.user_id = k.user_id and a.completed_at is null and (a.due_at at time zone tz)::date <= (now() at time zone tz)::date
          union all select b.title from public.assignments b where b.user_id = k.user_id and b.completed_at is null and (b.due_at at time zone tz)::date <= (now() at time zone tz)::date limit 10) x),
      'reminders', (select coalesce(jsonb_agg(r.title || ' at ' || to_char(r.remind_at at time zone tz, 'HH24:MI')), '[]') from public.reminders r where r.user_id = k.user_id and not r.done and (r.remind_at at time zone tz)::date = (now() at time zone tz)::date),
      'exams', (select coalesce(jsonb_agg(e.title || ' on ' || to_char(e.starts_at at time zone tz, 'Day DD Month')), '[]') from public.examinations e where e.user_id = k.user_id and e.starts_at between now() and now() + interval '14 days'));
  end if;

  if p_action not in ('add_task', 'add_reminder', 'add_note', 'add_event') or title = '' then return jsonb_build_object('error', 'request'); end if;
  -- A time given without a zone means the owner's own time, not the database's.
  begin at := case when p_args->>'at' ~ '(Z|[+-][0-9]{2}(:?[0-9]{2})?)$' then (p_args->>'at')::timestamptz else nullif(p_args->>'at', '')::timestamp at time zone tz end; exception when others then return jsonb_build_object('error', 'time'); end;
  if at is null and p_action in ('add_reminder', 'add_event') then return jsonb_build_object('error', 'time'); end if;
  if p_action = 'add_task' then insert into public.tasks (user_id, title, due_at) values (k.user_id, title, at);
  elsif p_action = 'add_reminder' then insert into public.reminders (user_id, title, remind_at) values (k.user_id, title, at);
  elsif p_action = 'add_event' then insert into public.calendar_events (user_id, title, starts_at) values (k.user_id, title, at);
  else insert into public.notes (user_id, title, body) values (k.user_id, title, left(coalesce(p_args->>'body', ''), 4000));
  end if;
  return jsonb_build_object('ok', true, 'when', to_char(at at time zone tz, 'Dy DD Mon, HH24:MI'));
end $$;
revoke all on function public.shortcut_do(text, text, jsonb) from public;
grant execute on function public.shortcut_do(text, text, jsonb) to anon, authenticated;

-- Surprise Viva: alerts at random times inside the chosen hours. Off until switched on in Settings.
create table if not exists private.viva_log (subscription_id uuid not null references public.push_subscriptions(id) on delete cascade, sent_at timestamptz not null default now(), day date not null);

create or replace function private.send_vivas() returns int language plpgsql security definer set search_path = '' as $$
declare s record; c record; local_now timestamp; tz text; per int; a int; b int; sent int; left_slots int; n int := 0;
  num text := '^[0-9]{1,2}$';
begin
  select * into c from private.alert_config;
  if not found then return 0; end if;
  for s in select p.*, pr.settings from public.push_subscriptions p join public.preferences pr on pr.user_id = p.user_id loop
    if coalesce(s.settings->>'vivaPerDay', '') !~ num then continue; end if;
    per := least(5, (s.settings->>'vivaPerDay')::int);
    a := case when coalesce(s.settings->>'vivaFrom', '') ~ num then (s.settings->>'vivaFrom')::int else 9 end;
    b := case when coalesce(s.settings->>'vivaTo', '') ~ num then (s.settings->>'vivaTo')::int else 20 end;
    tz := coalesce((select name from pg_catalog.pg_timezone_names where name = s.timezone), 'UTC');
    local_now := now() at time zone tz;
    if per = 0 or extract(hour from local_now) < a or extract(hour from local_now) >= b then continue; end if;
    select count(*) into sent from private.viva_log where subscription_id = s.id and day = local_now::date;
    if sent >= per or exists (select 1 from private.viva_log where subscription_id = s.id and sent_at > now() - interval '45 minutes') then continue; end if;
    left_slots := greatest(1, ((b * 60 - (extract(hour from local_now)::int * 60 + extract(minute from local_now)::int)) / 5));
    if random() >= (per - sent)::numeric / left_slots then continue; end if;
    insert into private.viva_log (subscription_id, day) values (s.id, local_now::date);
    perform net.http_post(url := c.url,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-alert-secret', c.secret),
      body := jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'title', 'Surprise viva', 'body', 'One question. Sixty seconds. Tap to answer.', 'url', '/#/viva'));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function private.send_vivas() from public;

select cron.schedule('jarvis-viva', '*/5 * * * *', 'select private.send_vivas()');
notify pgrst, 'reload schema';
select 'JARVIS anywhere is ready' as result;
