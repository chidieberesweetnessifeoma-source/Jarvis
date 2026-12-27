-- PROJECT JARVIS: initial schema. Run once in Supabase > SQL Editor.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  created_at timestamptz not null default now()
);

create table public.preferences (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  theme text not null default 'cyber' check (theme in ('cyber','quantum','arctic','minimal')),
  memory_enabled boolean not null default true,
  settings jsonb not null default '{}'
);

-- Every table below belongs to one owner. unique(id,user_id) lets child rows
-- prove that their parent has the same owner.
create or replace function pg_temp.owned(t text, cols text) returns void language plpgsql as $$
begin
  execute format('create table public.%I (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    created_at timestamptz not null default now(),
    %s, unique (id, user_id))', t, cols);
  execute format('create index on public.%I (user_id)', t);
end $$;

select pg_temp.owned('conversations', $c$ title text not null default 'New conversation' $c$);
select pg_temp.owned('messages', $c$ conversation_id uuid not null, role text not null check (role in ('user','assistant','tool')), content text not null,
  foreign key (conversation_id, user_id) references public.conversations(id, user_id) on delete cascade $c$);
select pg_temp.owned('tasks', $c$ title text not null check (char_length(title) between 1 and 200), notes text,
  category text not null default 'Personal' check (category in ('Academic','Personal','Work','Projects','Finance','Other')),
  priority int not null default 2 check (priority between 1 and 3), due_at timestamptz, remind_at timestamptz, recurrence text, completed_at timestamptz $c$);
select pg_temp.owned('courses', $c$ code text, title text not null, description text, credit_units numeric check (credit_units >= 0), lecturer text, semester text $c$);
select pg_temp.owned('assignments', $c$ course_id uuid, title text not null, instructions text, due_at timestamptz, priority int not null default 2, completed_at timestamptz,
  foreign key (course_id, user_id) references public.courses(id, user_id) on delete cascade $c$);
select pg_temp.owned('examinations', $c$ course_id uuid, title text not null, starts_at timestamptz, location text, revision_plan text,
  foreign key (course_id, user_id) references public.courses(id, user_id) on delete cascade $c$);
select pg_temp.owned('timetable_events', $c$ course_id uuid, title text not null, weekday int not null check (weekday between 0 and 6), start_time time not null, end_time time not null check (end_time > start_time), location text,
  foreign key (course_id, user_id) references public.courses(id, user_id) on delete cascade $c$);
select pg_temp.owned('study_sessions', $c$ course_id uuid, started_at timestamptz not null default now(), minutes int not null check (minutes > 0), focus_goal text, notes text,
  foreign key (course_id, user_id) references public.courses(id, user_id) on delete set null (course_id) $c$);
select pg_temp.owned('grades', $c$ course_id uuid, label text not null, score numeric not null check (score >= 0), max_score numeric not null default 100 check (max_score > 0),
  foreign key (course_id, user_id) references public.courses(id, user_id) on delete cascade $c$);
select pg_temp.owned('folders', $c$ name text not null $c$);
select pg_temp.owned('notes', $c$ folder_id uuid, title text not null, body text not null default '', tags text[] not null default '{}', pinned boolean not null default false,
  foreign key (folder_id, user_id) references public.folders(id, user_id) on delete set null (folder_id) $c$);
select pg_temp.owned('calendar_events', $c$ title text not null, starts_at timestamptz not null, ends_at timestamptz check (ends_at >= starts_at), location text $c$);
select pg_temp.owned('reminders', $c$ title text not null, remind_at timestamptz not null, done boolean not null default false $c$);
select pg_temp.owned('transactions', $c$ kind text not null check (kind in ('income','expense')), amount numeric(12,2) not null check (amount > 0), category text not null default 'Other', note text, occurred_on date not null default current_date $c$);
select pg_temp.owned('budgets', $c$ category text not null, month date not null, amount numeric(12,2) not null check (amount >= 0) $c$);
select pg_temp.owned('savings_goals', $c$ title text not null, target numeric(12,2) not null check (target > 0), saved numeric(12,2) not null default 0 check (saved >= 0), due_on date $c$);
select pg_temp.owned('personal_goals', $c$ title text not null, horizon text not null default 'short' check (horizon in ('short','long')), progress int not null default 0 check (progress between 0 and 100), due_on date $c$);
select pg_temp.owned('habits', $c$ title text not null, frequency text not null default 'daily' check (frequency in ('daily','weekly')) $c$);
select pg_temp.owned('habit_logs', $c$ habit_id uuid not null, done_on date not null default current_date, unique (habit_id, done_on),
  foreign key (habit_id, user_id) references public.habits(id, user_id) on delete cascade $c$);
select pg_temp.owned('uploaded_files', $c$ name text not null, storage_path text not null, mime_type text, size_bytes bigint check (size_bytes >= 0) $c$);
select pg_temp.owned('saved_memories', $c$ content text not null, category text $c$);
select pg_temp.owned('automations', $c$ name text not null, shortcut_name text, enabled boolean not null default false $c$);
select pg_temp.owned('automation_logs', $c$ automation_id uuid not null, status text not null check (status in ('requested','confirmed','failed')), detail text,
  foreign key (automation_id, user_id) references public.automations(id, user_id) on delete cascade $c$);

-- Row Level Security: each signed-in user sees and changes only their own rows.
do $$
declare t text; k text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename in (
    'profiles','preferences','conversations','messages','tasks','courses','assignments','examinations','timetable_events',
    'study_sessions','grades','notes','folders','calendar_events','reminders','transactions','budgets','savings_goals',
    'personal_goals','habits','habit_logs','uploaded_files','saved_memories','automations','automation_logs')
  loop
    k := case when t = 'profiles' then 'id' else 'user_id' end;
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy own_rows on public.%I for all to authenticated using ((select auth.uid()) = %I) with check ((select auth.uid()) = %I)', t, k, k);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Create a profile automatically for each new account.
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name) values (new.id, left(new.raw_user_meta_data->>'display_name', 80));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Lets a signed-in user delete their own account (all their rows cascade).
create function public.delete_own_account() returns void language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid();
$$;
revoke execute on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;
