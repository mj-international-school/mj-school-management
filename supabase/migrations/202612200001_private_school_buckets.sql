-- Private buckets for the M.J. International School file gateway.
-- Only the server-side Edge Function uses the Supabase service-role key.
-- Browser users must never receive direct Storage table access.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('student-photos', 'student-photos', false, 5242880, array['image/jpeg','image/png','image/webp']),
  ('staff-photos', 'staff-photos', false, 5242880, array['image/jpeg','image/png','image/webp']),
  ('attendance-photos', 'attendance-photos', false, 5242880, array['image/jpeg','image/png','image/webp']),
  ('student-documents', 'student-documents', false, 15728640, array['application/pdf','image/jpeg','image/png']),
  ('staff-documents', 'staff-documents', false, 15728640, array['application/pdf','image/jpeg','image/png']),
  ('school-identity', 'school-identity', false, 5242880, array['image/jpeg','image/png','image/webp']),
  ('academic-attachments', 'academic-attachments', false, 15728640, null),
  ('purchase-bills', 'purchase-bills', false, 15728640, array['application/pdf','image/jpeg','image/png'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Deliberately create no anon/authenticated policies. The private gateway
-- verifies Firebase ID tokens and uses the server-only service-role key.
