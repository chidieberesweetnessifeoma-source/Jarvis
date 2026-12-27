-- PROJECT JARVIS: private file storage. Run once in Supabase > SQL Editor, after 0001.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('files', 'files', false, 10485760, array['application/pdf','text/plain','text/csv','image/png','image/jpeg','image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do nothing;

-- Each user may only touch objects inside the folder named after their own id.
create policy "own files" on storage.objects for all to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);

alter table public.uploaded_files add column category text, add column assignment_id uuid, add column note_id uuid,
  add foreign key (assignment_id, user_id) references public.assignments(id, user_id) on delete set null (assignment_id),
  add foreign key (note_id, user_id) references public.notes(id, user_id) on delete set null (note_id);

select 'Files are ready' as result;
