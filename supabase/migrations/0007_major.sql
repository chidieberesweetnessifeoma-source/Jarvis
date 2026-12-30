-- PROJECT JARVIS: Exam Hall, Second Brain, Writing Studio and Opportunity Tracker. Run once in Supabase > SQL Editor, after 0002.
create table public.mock_exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  title text not null check (char_length(title) between 1 and 200),
  minutes int not null check (minutes between 5 and 240),
  questions jsonb not null,
  answers jsonb not null default '[]',
  results jsonb,
  started_at timestamptz,
  submitted_at timestamptz
);

create table public.writings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  kind text not null default 'assignment' check (kind in ('assignment','cv')),
  title text not null check (char_length(title) between 1 and 200),
  brief text not null default '' check (char_length(brief) <= 8000),
  body text not null default '' check (char_length(body) <= 60000)
);

create table public.opportunities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  kind text not null default 'Scholarship' check (kind in ('Scholarship','Internship','Moot or competition','Other')),
  title text not null check (char_length(title) between 1 and 200),
  organisation text,
  url text check (url is null or url ~* '^https?://'),
  deadline date,
  status text not null default 'Saved' check (status in ('Saved','Applying','Applied','Won','Closed')),
  notes text not null default '' check (char_length(notes) <= 8000),
  reminder_id uuid
);

-- The searchable text of each uploaded file, for Second Brain. Removed with the file.
create table public.file_texts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  file_id uuid not null unique,
  body text not null default '' check (char_length(body) <= 200000),
  problem text,
  foreign key (file_id, user_id) references public.uploaded_files(id, user_id) on delete cascade
);

do $$
declare t text;
begin
  foreach t in array array['mock_exams','writings','opportunities','file_texts'] loop
    execute format('create index on public.%I (user_id)', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy own_rows on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
select 'New features are ready' as result;
