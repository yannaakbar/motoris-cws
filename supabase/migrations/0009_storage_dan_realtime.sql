-- =============================================================
-- 0009_storage_dan_realtime.sql
-- Bucket private slip-gaji + kebijakan akses, dan publikasi Realtime.
-- Foto outlet TIDAK di Supabase Storage (di Cloudflare R2, lihat PRD §6).
-- =============================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('slip-gaji', 'slip-gaji', false, 2097152, array['application/pdf'])
on conflict (id) do nothing;

-- Admin: kelola semua PDF slip.
create policy slip_gaji_pdf_admin on storage.objects
  for all to authenticated
  using (bucket_id = 'slip-gaji' and (select public.is_admin()))
  with check (bucket_id = 'slip-gaji' and (select public.is_admin()));

-- Motoris: hanya bisa membuat signed URL untuk PDF slip miliknya yang sudah dibayar.
create policy slip_gaji_pdf_motoris_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'slip-gaji'
    and exists (
      select 1 from public.slip_gaji s
      where s.pdf_path = name
        and s.karyawan_id = (select auth.uid())
        and s.status = 'dibayar'
        and s.dihapus_pada is null
    )
  );

-- Realtime untuk dashboard (RLS tetap berlaku pada event postgres_changes).
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['realisasi_kpi', 'rekap_harian'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$$;
