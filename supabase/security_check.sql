-- Read-only. Run in Supabase > SQL Editor. Every row should say OK.
select 'Tables without row level security' as check, case when count(*) = 0 then 'OK' else 'PROBLEM: ' || string_agg(tablename, ', ') end as result
  from pg_tables where schemaname = 'public' and not rowsecurity
union all
select 'Tables signed-out visitors can read or change', case when count(*) = 0 then 'OK' else 'PROBLEM: ' || string_agg(tablename, ', ') end
  from pg_tables where schemaname = 'public'
  and has_table_privilege('anon', format('%I.%I', schemaname, tablename), 'select,insert,update,delete')
union all
select 'Tables without an owner-only rule', case when count(*) = 0 then 'OK' else 'PROBLEM: ' || string_agg(t.tablename, ', ') end
  from pg_tables t where t.schemaname = 'public'
  and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.tablename and p.policyname = 'own_rows')
union all
select 'File storage is private', case when exists (select 1 from storage.buckets where id = 'files' and not public) then 'OK' else 'PROBLEM' end
union all
select 'File storage owner-only rule', case when exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'own files') then 'OK' else 'PROBLEM' end;
