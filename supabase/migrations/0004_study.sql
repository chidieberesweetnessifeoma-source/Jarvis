-- PROJECT JARVIS: flashcards, case briefs and study plans. Run once in Supabase > SQL Editor, after 0001.
create table public.flashcards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  deck text not null check (char_length(deck) between 1 and 80),
  front text not null check (char_length(front) between 1 and 1000),
  back text not null check (char_length(back) between 1 and 2000),
  box int not null default 1 check (box between 1 and 5),
  due_on date not null default current_date,
  reviews int not null default 0,
  lapses int not null default 0
);

create table public.case_briefs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 200),
  citation text, court text, year text, topic text,
  facts text not null default '' check (char_length(facts) <= 20000),
  issue text not null default '' check (char_length(issue) <= 20000),
  holding text not null default '' check (char_length(holding) <= 20000),
  reasoning text not null default '' check (char_length(reasoning) <= 20000),
  notes text not null default '' check (char_length(notes) <= 20000)
);

create table public.study_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  exam_id uuid not null,
  topic text not null check (char_length(topic) between 1 and 200),
  day date not null,
  minutes int not null check (minutes between 5 and 240),
  done boolean not null default false,
  foreign key (exam_id, user_id) references public.examinations(id, user_id) on delete cascade
);

do $$
declare t text;
begin
  foreach t in array array['flashcards','case_briefs','study_blocks'] loop
    execute format('create index on public.%I (user_id)', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy own_rows on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
select 'Study tools are ready' as result;
