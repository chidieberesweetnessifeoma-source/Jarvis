-- Run after 0001. These tables are accessible only to the server's service role.
create table public.spotify_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  encrypted_tokens text not null,
  lease_id uuid,
  lease_until timestamptz,
  updated_at timestamptz not null default now()
);

create table public.spotify_oauth_states (
  state_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);
create index on public.spotify_oauth_states (expires_at);

alter table public.spotify_connections enable row level security;
alter table public.spotify_oauth_states enable row level security;
revoke all on public.spotify_connections, public.spotify_oauth_states from public, anon, authenticated;
grant select, insert, update, delete on public.spotify_connections, public.spotify_oauth_states to service_role;
-- Defense in depth if authenticated table grants are accidentally added later.
create policy own_rows on public.spotify_connections for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy own_rows on public.spotify_oauth_states for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
