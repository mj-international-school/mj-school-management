-- Single private bucket used by school-file-gateway.
-- Existing dashboard-created bucket is preserved; this migration is idempotent.
insert into storage.buckets (id, name, public, file_size_limit)
values ('school-private-files', 'school-private-files', false, 52428800)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit;

-- No client-side Storage policies are added. The Edge Function uses its
-- server-only Supabase secret key after validating Firebase identity/permissions.
