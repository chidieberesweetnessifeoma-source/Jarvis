-- PROJECT JARVIS: Law Firm Simulator. Run once in Supabase > SQL Editor.
create table public.firm_matters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  title text not null check (char_length(title) between 1 and 200),
  area text not null default 'Corporate',
  client text not null default '',
  brief text not null default '' check (char_length(brief) <= 4000),
  secret text not null default '' check (char_length(secret) <= 3000),
  clause text not null default '' check (char_length(clause) <= 3000),
  chat jsonb not null default '[]' check (pg_column_size(chat) < 200000),
  steps jsonb not null default '[]' check (pg_column_size(steps) < 200000),
  stage int not null default 0 check (stage between 0 and 4),
  status text not null default 'Open' check (status in ('Open', 'Closed'))
);
create index on public.firm_matters (user_id);
alter table public.firm_matters enable row level security;
create policy own_rows on public.firm_matters for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.firm_matters from anon;
grant select, insert, update, delete on public.firm_matters to authenticated;
notify pgrst, 'reload schema';
select 'The law firm is open' as result;
