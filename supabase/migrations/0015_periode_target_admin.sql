-- =============================================================
-- 0015_periode_target_admin.sql
-- Menu admin Periode KPI (4.8) & Target KPI (4.9):
--   - periode baru default nonaktif; aktifkan_periode menukar periode aktif dalam satu transaksi
--   - semua target KPI bilangan bulat (EC P1/P2/GDP, Omset, Call, Kopi; HK sudah integer).
--     realisasi_kpi tidak diubah (tetap numeric 2 desimal, menunggu keputusan modul rekap).
--   - v_periode_kpi: periode + jumlah target terisi
--   - simpan_target_massal: tambah/ubah banyak target sekaligus; ubah wajib alasan (audit_log)
--   - hapus_target: soft delete dengan alasan
-- Semua fungsi security invoker: RLS admin tetap berlaku dan audit mencatat pelaku (auth.uid()).
-- TODO(modul rekap 4.4/4.10): kunci rekap/target/realisasi periode ditutup di level tabel (trigger/RLS).
--   Saat ini hanya simpan_target_massal & hapus_target yang menolak periode ditutup.
-- =============================================================

-- ---------- Periode ----------
alter table public.periode_kpi alter column status set default 'nonaktif';

create or replace function public.aktifkan_periode(p_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  perform 1 from public.periode_kpi where id = p_id for update;
  if not found then
    raise exception 'Periode tidak ditemukan' using errcode = 'P0002';
  end if;

  -- Nonaktifkan dulu yang lain agar unique index satu-aktif tidak bentrok.
  update public.periode_kpi set status = 'nonaktif' where status = 'aktif' and id <> p_id;
  update public.periode_kpi set status = 'aktif' where id = p_id;
end;
$$;

revoke all on function public.aktifkan_periode(uuid) from public, anon;
grant execute on function public.aktifkan_periode(uuid) to authenticated;

create view public.v_periode_kpi
with (security_invoker = true) as
select
  p.*,
  (select count(*) from public.target_kpi t where t.periode_id = p.id and t.dihapus_pada is null)::integer as jumlah_target
from public.periode_kpi p;

-- ---------- Target: nilai bulat ----------
alter table public.target_kpi
  add constraint target_kpi_nilai_bulat check (
    ec_p1 = trunc(ec_p1) and ec_p2 = trunc(ec_p2) and ec_gdp = trunc(ec_gdp)
    and omset = trunc(omset) and call = trunc(call) and kopi = trunc(kopi)
  );

-- ---------- Simpan massal ----------
-- p_data: [{karyawan_id, ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk}, ...]; nilai kosong = 0, hk kosong = hk_target periode.
-- Baru → insert (tanpa alasan). Sudah ada & sama → dilewati. Sudah ada & beda → update bila p_timpa (alasan wajib), selain itu dilewati.
-- Semua divalidasi dulu; satu galat = tidak ada yang tersimpan.
create or replace function public.simpan_target_massal(
  p_periode_id uuid,
  p_data       jsonb,
  p_alasan     text default null,
  p_timpa      boolean default true
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_periode  public.periode_kpi;
  v_item     jsonb;
  v_rencana  jsonb := '[]'::jsonb;
  v_karyawan uuid;
  v_profil   record;
  v_lama     public.target_kpi;
  v_aksi     text;
  v_ec_p1    numeric;
  v_ec_p2    numeric;
  v_ec_gdp   numeric;
  v_omset    numeric;
  v_call     numeric;
  v_kopi     numeric;
  v_hk_num   numeric;
  v_hk       integer;
  v_alasan   text := trim(coalesce(p_alasan, ''));
  v_ditambah integer := 0;
  v_diubah   integer := 0;
  v_dilewati integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  select * into v_periode from public.periode_kpi where id = p_periode_id;
  if not found then
    raise exception 'Periode tidak ditemukan' using errcode = 'P0002';
  end if;
  if v_periode.status = 'ditutup' then
    raise exception 'Periode sudah ditutup; target tidak bisa diubah' using errcode = 'P0001';
  end if;

  if p_data is null or jsonb_typeof(p_data) <> 'array' then
    raise exception 'Data target tidak valid' using errcode = '22P02';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_data) e
    group by e ->> 'karyawan_id' having count(*) > 1
  ) then
    raise exception 'Satu karyawan muncul lebih dari sekali' using errcode = '22P02';
  end if;

  -- Tahap 1: validasi & rencana.
  for v_item in select * from jsonb_array_elements(p_data) loop
    v_karyawan := (v_item ->> 'karyawan_id')::uuid;
    select p.id_karyawan, p.role, p.status into v_profil from public.profiles p where p.id = v_karyawan;
    if not found or v_profil.role <> 'motoris' or v_profil.status <> 'aktif' then
      raise exception 'Karyawan % bukan motoris aktif', coalesce(v_profil.id_karyawan, v_karyawan::text)
        using errcode = 'P0001';
    end if;

    v_ec_p1  := coalesce((v_item ->> 'ec_p1')::numeric, 0);
    v_ec_p2  := coalesce((v_item ->> 'ec_p2')::numeric, 0);
    v_ec_gdp := coalesce((v_item ->> 'ec_gdp')::numeric, 0);
    v_omset  := coalesce((v_item ->> 'omset')::numeric, 0);
    v_call   := coalesce((v_item ->> 'call')::numeric, 0);
    v_kopi   := coalesce((v_item ->> 'kopi')::numeric, 0);
    v_hk_num := coalesce((v_item ->> 'hk')::numeric, v_periode.hk_target);

    if v_ec_p1 <> trunc(v_ec_p1) or v_ec_p2 <> trunc(v_ec_p2) or v_ec_gdp <> trunc(v_ec_gdp)
       or v_omset <> trunc(v_omset) or v_call <> trunc(v_call) or v_kopi <> trunc(v_kopi)
       or v_hk_num <> trunc(v_hk_num) then
      raise exception 'Target KPI karyawan % harus bilangan bulat', coalesce(v_profil.id_karyawan, v_karyawan::text)
        using errcode = '22P02';
    end if;
    v_hk := v_hk_num::integer;

    select * into v_lama from public.target_kpi t
    where t.periode_id = p_periode_id and t.karyawan_id = v_karyawan and t.dihapus_pada is null;

    if not found then
      v_aksi := 'tambah';
    elsif not p_timpa
       or (v_lama.ec_p1, v_lama.ec_p2, v_lama.ec_gdp, v_lama.omset, v_lama.call, v_lama.kopi, v_lama.hk)
          is not distinct from (v_ec_p1, v_ec_p2, v_ec_gdp, v_omset, v_call, v_kopi, v_hk) then
      v_aksi := 'lewati';
    else
      v_aksi := 'ubah';
    end if;

    v_rencana := v_rencana || jsonb_build_array(jsonb_build_object(
      'aksi', v_aksi, 'id', v_lama.id, 'karyawan_id', v_karyawan,
      'ec_p1', v_ec_p1, 'ec_p2', v_ec_p2, 'ec_gdp', v_ec_gdp, 'omset', v_omset,
      'call', v_call, 'kopi', v_kopi, 'hk', v_hk
    ));
  end loop;

  if exists (select 1 from jsonb_array_elements(v_rencana) r where r ->> 'aksi' = 'ubah')
     and length(v_alasan) < 3 then
    raise exception 'Alasan perubahan target wajib diisi' using errcode = '22023';
  end if;
  if length(v_alasan) >= 3 then
    perform set_config('app.alasan', v_alasan, true);
  end if;

  -- Tahap 2: tulis.
  for v_item in select * from jsonb_array_elements(v_rencana) loop
    if v_item ->> 'aksi' = 'tambah' then
      insert into public.target_kpi (periode_id, karyawan_id, ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk)
      values (
        p_periode_id, (v_item ->> 'karyawan_id')::uuid,
        (v_item ->> 'ec_p1')::numeric, (v_item ->> 'ec_p2')::numeric, (v_item ->> 'ec_gdp')::numeric,
        (v_item ->> 'omset')::numeric, (v_item ->> 'call')::numeric, (v_item ->> 'kopi')::numeric,
        (v_item ->> 'hk')::integer
      );
      v_ditambah := v_ditambah + 1;
    elsif v_item ->> 'aksi' = 'ubah' then
      update public.target_kpi set
        ec_p1  = (v_item ->> 'ec_p1')::numeric,
        ec_p2  = (v_item ->> 'ec_p2')::numeric,
        ec_gdp = (v_item ->> 'ec_gdp')::numeric,
        omset  = (v_item ->> 'omset')::numeric,
        call   = (v_item ->> 'call')::numeric,
        kopi   = (v_item ->> 'kopi')::numeric,
        hk     = (v_item ->> 'hk')::integer
      where id = (v_item ->> 'id')::uuid;
      v_diubah := v_diubah + 1;
    else
      v_dilewati := v_dilewati + 1;
    end if;
  end loop;

  return jsonb_build_object('ditambah', v_ditambah, 'diubah', v_diubah, 'dilewati', v_dilewati);
end;
$$;

revoke all on function public.simpan_target_massal(uuid, jsonb, text, boolean) from public, anon;
grant execute on function public.simpan_target_massal(uuid, jsonb, text, boolean) to authenticated;

-- ---------- Hapus target (soft delete) ----------
create or replace function public.hapus_target(p_id uuid, p_alasan text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_status public.status_periode;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  if length(trim(coalesce(p_alasan, ''))) < 3 then
    raise exception 'Alasan hapus wajib diisi' using errcode = '22023';
  end if;

  select p.status into v_status
  from public.target_kpi t join public.periode_kpi p on p.id = t.periode_id
  where t.id = p_id and t.dihapus_pada is null;
  if not found then
    raise exception 'Target tidak ditemukan' using errcode = 'P0002';
  end if;
  if v_status = 'ditutup' then
    raise exception 'Periode sudah ditutup; target tidak bisa dihapus' using errcode = 'P0001';
  end if;

  perform set_config('app.alasan', trim(p_alasan), true);
  update public.target_kpi set dihapus_pada = now() where id = p_id;
end;
$$;

revoke all on function public.hapus_target(uuid, text) from public, anon;
grant execute on function public.hapus_target(uuid, text) to authenticated;
