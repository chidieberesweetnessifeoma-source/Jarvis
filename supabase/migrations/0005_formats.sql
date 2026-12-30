-- PROJECT JARVIS: allow more file types. Run once in Supabase > SQL Editor, after 0002.
update storage.buckets set allowed_mime_types = array[
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.presentation', 'application/vnd.oasis.opendocument.spreadsheet',
  'application/rtf', 'text/plain', 'text/markdown', 'text/csv',
  'image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif'
] where id = 'files';

select 'More file types are ready' as result;
