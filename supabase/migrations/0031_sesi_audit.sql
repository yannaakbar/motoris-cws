-- =============================================================
-- 0031_sesi_audit.sql
-- Modul 4.17 (admin): sesi aktif & paksa logout, audit log, keputusan No. 38.
--   - Paksa logout menghapus public.sesi_aktif DAN auth.sessions user tsb
--     (FK auth.refresh_tokens.session_id on delete cascade → refresh token ikut mati).
--     Tanpa service role: fungsi security definer milik postgres.
--   - Paksa logout dicatat langsung ke audit_log (tabel 'sesi_aktif', aksi DELETE);
--     login/perpanjang/logout biasa tidak dicatat (sesi_aktif tanpa trigger audit).
--   - Reset password & nonaktifkan karyawan (4.5) memakai jalur yang sama
--     (paksa_logout_karyawan, alasan otomatis).
--   - Baca: daftar_sesi_aktif, daftar_audit (paginasi + label record), detail_audit (jsonb).
-- =============================================================

-- Pengaman: hentikan migration bila peran pemilik fungsi tidak boleh menghapus auth.sessions.
do $$
begin
  if to_regclass('auth.sessions') is null then
    raise exception '0031: tabel auth.sessions tidak ditemukan';
  end if;
  if not has_table_privilege('auth.sessions', 'DELETE') then
    raise exception '0031: peran % tidak punya hak DELETE pada auth.sessions; paksa logout tidak bisa mencabut refresh token', current_user;
  end if;
end;
$$;

-- ---------- Index audit_log ----------
-- audit_log_waktu_idx (waktu desc) sudah ada sejak 0008.
drop index if exists public.audit_log_oleh_idx;
create index if not exists audit_log_oleh_waktu_idx  on public.audit_log (oleh, waktu desc);
create index if not exists audit_log_tabel_waktu_idx on public.audit_log (tabel, waktu desc);

-- ---------- Paksa logout ----------
-- Internal (tanpa cek akses): hapus sesi aplikasi + sesi Auth, catat audit bila ada yang dihapus.
-- Hasil: {ada_sesi, sesi_auth_dihapus}.
create or replace function public._paksa_logout_internal(p_user_id uuid, p_alasan text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lama public.sesi_aktif;
  v_auth integer;
begin
  delete from public.sesi_aktif where user_id = p_user_id returning * into v_lama;
  delete from auth.sessions where user_id = p_user_id;
  get diagnostics v_auth = row_count;

  if v_lama.user_id is null and v_auth = 0 then
    return jsonb_build_object('ada_sesi', false, 'sesi_auth_dihapus', 0);
  end if;

  insert into public.audit_log (tabel, record_id, aksi, data_lama, data_baru, alasan, oleh)
  values (
    'sesi_aktif',
    p_user_id::text,
    'DELETE',
    coalesce(to_jsonb(v_lama), jsonb_build_object('user_id', p_user_id))
      || jsonb_build_object('sesi_auth_dihapus', v_auth),
    null,
    p_alasan,
    auth.uid()
  );

  return jsonb_build_object('ada_sesi', true, 'sesi_auth_dihapus', v_auth);
end;
$$;

revoke all on function public._paksa_logout_internal(uuid, text) from public, anon, authenticated;

-- Paksa logout satu user. Admin tidak bisa memaksa logout dirinya sendiri (pakai tombol Keluar).
create or replace function public.paksa_logout(p_user_id uuid, p_alasan text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alasan text;
  v_nama   text;
  v_hasil  jsonb;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  v_alasan := public.alasan_wajib(p_alasan);
  if p_user_id is null or p_user_id = auth.uid() then
    raise exception 'Tidak bisa memaksa logout akun sendiri. Pakai tombol Keluar.' using errcode = '22023';
  end if;

  select nama into v_nama from public.profiles where id = p_user_id;
  if not found then
    raise exception 'Pengguna tidak ditemukan' using errcode = 'P0002';
  end if;

  if not exists (select 1 from public.sesi_aktif where user_id = p_user_id and kedaluwarsa_pada > now())
     and not exists (select 1 from auth.sessions where user_id = p_user_id) then
    raise exception '% tidak punya sesi aktif', v_nama using errcode = '22023';
  end if;

  v_hasil := public._paksa_logout_internal(p_user_id, v_alasan);
  return jsonb_build_object('nama', v_nama, 'sesi_auth_dihapus', v_hasil -> 'sesi_auth_dihapus');
end;
$$;

-- Paksa logout semua motoris (atau semua pengguna lain bila p_termasuk_admin).
-- Mencakup baris sesi_aktif yang sudah kedaluwarsa dan sesi Auth tanpa baris sesi_aktif,
-- agar refresh token-nya ikut mati. Pemanggil selalu dikecualikan. Satu baris audit per user.
create or replace function public.paksa_logout_semua(p_alasan text, p_termasuk_admin boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alasan text;
  v_id     uuid;
  v_jumlah integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  v_alasan := public.alasan_wajib(p_alasan);

  for v_id in
    select p.id
    from public.profiles p
    where p.id <> auth.uid()
      and (p.role = 'motoris' or coalesce(p_termasuk_admin, false))
      and (exists (select 1 from public.sesi_aktif s where s.user_id = p.id)
           or exists (select 1 from auth.sessions a where a.user_id = p.id))
    order by p.nama, p.id
  loop
    if (public._paksa_logout_internal(v_id, v_alasan) ->> 'ada_sesi')::boolean then
      v_jumlah := v_jumlah + 1;
    end if;
  end loop;

  return jsonb_build_object('jumlah', v_jumlah);
end;
$$;

-- Dipanggil Server Action modul Karyawan setelah reset password / nonaktifkan.
-- Tidak menolak bila tanpa sesi (cukup tidak mencatat apa pun) dan tidak menolak akun nonaktif.
create or replace function public.paksa_logout_karyawan(p_user_id uuid, p_jenis text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alasan text;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  v_alasan := case p_jenis
    when 'reset_password' then 'Reset password oleh admin'
    when 'nonaktif'       then 'Karyawan dinonaktifkan'
  end;
  if v_alasan is null then
    raise exception 'Jenis paksa logout tidak dikenal: %', p_jenis using errcode = '22023';
  end if;
  if p_user_id is null or p_user_id = auth.uid() then
    raise exception 'Tidak bisa memaksa logout akun sendiri' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'Pengguna tidak ditemukan' using errcode = 'P0002';
  end if;

  return public._paksa_logout_internal(p_user_id, v_alasan);
end;
$$;

-- ---------- Daftar sesi aktif ----------
-- jsonb array (tidak terpotong max-rows). Sesi kedaluwarsa tidak ditampilkan.
create or replace function public.daftar_sesi_aktif()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'user_id', s.user_id,
             'nama', p.nama,
             'id_karyawan', p.id_karyawan,
             'role', p.role,
             'dibuat_pada', s.dibuat_pada,
             'terakhir_aktif', s.terakhir_aktif,
             'kedaluwarsa_pada', s.kedaluwarsa_pada,
             'user_agent', s.user_agent,
             'ip', host(s.ip),
             'sesi_saya', s.user_id = auth.uid())
           order by (p.role = 'admin') desc, p.nama, s.user_id)
    from public.sesi_aktif s
    join public.profiles p on p.id = s.user_id
    where s.kedaluwarsa_pada > now()
  ), '[]'::jsonb);
end;
$$;

-- ---------- Label record audit ----------
-- Teks mudah dibaca dari id di baris audit (bukan dari nama). Null bila tidak dikenal.
create or replace function public._label_audit(p_tabel text, p_record_id text, p_row jsonb)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_karyawan text;
  v_produk   text;
  v_periode  text;
  v_tanggal  text;
begin
  if p_row is null then
    return null;
  end if;

  if p_row ? 'karyawan_id' then
    select nama into v_karyawan from public.profiles where id = (p_row ->> 'karyawan_id')::uuid;
  end if;
  if p_row ? 'produk_id' then
    select nama into v_produk from public.produk where id = (p_row ->> 'produk_id')::uuid;
  end if;
  if p_row ? 'periode_id' then
    select public.label_periode(bulan, tahun) into v_periode
    from public.periode_kpi where id = (p_row ->> 'periode_id')::uuid;
  end if;
  if p_row ? 'tanggal' then
    v_tanggal := to_char((p_row ->> 'tanggal')::date, 'DD-MM-YYYY');
  end if;

  return case p_tabel
    when 'target_kpi'      then nullif(concat_ws(' · ', v_karyawan, v_periode), '')
    when 'realisasi_kpi'   then nullif(concat_ws(' · ', v_karyawan, v_periode), '')
    when 'insentif'        then nullif(concat_ws(' · ', v_karyawan, v_periode), '')
    when 'slip_gaji'       then nullif(concat_ws(' · ', v_karyawan,
                                  public.label_periode((p_row ->> 'bulan')::int, (p_row ->> 'tahun')::int)), '')
    when 'periode_gaji'    then 'Periode gaji ' || public.label_periode((p_row ->> 'bulan')::int, (p_row ->> 'tahun')::int)
    when 'produk_harga'    then nullif(concat_ws(' · ', v_produk,
                                  'berlaku ' || to_char((p_row ->> 'berlaku_mulai')::date, 'DD-MM-YYYY')), '')
    when 'produk'          then p_row ->> 'nama'
    when 'profiles'        then p_row ->> 'nama'
    when 'outlet'          then nullif(concat_ws(' · ', p_row ->> 'kode_outlet', p_row ->> 'nama_outlet'), '')
    when 'cek_outlet'      then p_row ->> 'nama'
    when 'cek_outlet_item' then nullif(concat_ws(' · ',
                                  (select c.nama from public.cek_outlet c where c.id = (p_row ->> 'cek_outlet_id')::uuid),
                                  (select o.nama_outlet from public.outlet o where o.id = (p_row ->> 'outlet_id')::uuid)), '')
    when 'rekap_harian'    then nullif(concat_ws(' · ', v_karyawan, v_tanggal), '')
    when 'rekap_harian_item' then (
      select nullif(concat_ws(' · ', p.nama, to_char(r.tanggal, 'DD-MM-YYYY'), v_produk), '')
      from public.rekap_harian r
      left join public.profiles p on p.id = r.karyawan_id
      where r.id = (p_row ->> 'rekap_id')::uuid)
    when 'stok_mutasi'     then nullif(concat_ws(' · ', v_karyawan, v_produk, v_tanggal,
                                  replace(p_row ->> 'jenis', '_', ' ')), '')
    when 'bon_stok_harian' then nullif(concat_ws(' · ', v_produk, v_tanggal), '')
    when 'aturan_insentif' then concat_ws(' · ', upper(replace(p_row ->> 'kpi', '_', ' ')), coalesce(v_periode, 'Default'))
    when 'parameter_gaji'  then 'Berlaku mulai ' || to_char((p_row ->> 'berlaku_mulai')::date, 'DD-MM-YYYY')
    when 'setting_umum'    then 'Setting umum'
    when 'kunci_rekap'     then 'Tanggal ' || v_tanggal
    when 'cetak_setoran'   then 'Setoran ' || (p_row ->> 'jenis') || ' · ' || v_tanggal
    when 'sesi_aktif'      then (select nama from public.profiles where id = p_record_id::uuid)
  end;
end;
$$;

revoke all on function public._label_audit(text, text, jsonb) from public, anon, authenticated;

-- ---------- Daftar audit ----------
-- Hasil: {total, baris: [...], pengubah: [{id, nama}]}. Tanggal = Asia/Jakarta.
-- p_cari mencari record_id dan alasan (tidak peka huruf besar).
create or replace function public.daftar_audit(
  p_tabel   text    default null,
  p_oleh    uuid    default null,
  p_dari    date    default null,
  p_sampai  date    default null,
  p_cari    text    default null,
  p_hal     integer default 1,
  p_per_hal integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tabel   text := nullif(trim(p_tabel), '');
  v_cari    text := nullif(trim(p_cari), '');
  v_pola    text;
  v_dari    timestamptz;
  v_sampai  timestamptz;
  v_hal     integer := greatest(coalesce(p_hal, 1), 1);
  v_per_hal integer := coalesce(p_per_hal, 50);
  v_total   bigint;
  v_baris   jsonb;
  v_peng    jsonb;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  if v_per_hal < 1 or v_per_hal > 100 then
    raise exception 'Jumlah per halaman harus 1–100' using errcode = '22023';
  end if;
  if p_dari is not null and p_sampai is not null and p_dari > p_sampai then
    raise exception 'Tanggal awal tidak boleh setelah tanggal akhir' using errcode = '22023';
  end if;
  if v_cari is not null then
    v_pola := '%' || replace(replace(replace(left(v_cari, 100), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  v_dari   := p_dari::timestamp at time zone 'Asia/Jakarta';
  v_sampai := (p_sampai + 1)::timestamp at time zone 'Asia/Jakarta';

  select count(*) into v_total
  from public.audit_log a
  where (v_tabel is null or a.tabel = v_tabel)
    and (p_oleh is null or a.oleh = p_oleh)
    and (v_dari is null or a.waktu >= v_dari)
    and (v_sampai is null or a.waktu < v_sampai)
    and (v_pola is null or a.record_id ilike v_pola or a.alasan ilike v_pola);

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', h.id,
           'waktu', h.waktu,
           'tabel', h.tabel,
           'aksi', h.aksi,
           'record_id', h.record_id,
           'alasan', h.alasan,
           'oleh', h.oleh,
           'nama_pengubah', p.nama,
           'label', public._label_audit(h.tabel, h.record_id, coalesce(h.data_baru, h.data_lama)),
           'jumlah_kolom_berubah', case when h.aksi = 'UPDATE' then (
             select count(*) from jsonb_object_keys(h.data_lama || h.data_baru) k
             where (h.data_lama -> k) is distinct from (h.data_baru -> k)) end)
         order by h.waktu desc, h.id desc), '[]'::jsonb)
  into v_baris
  from (
    select a.*
    from public.audit_log a
    where (v_tabel is null or a.tabel = v_tabel)
      and (p_oleh is null or a.oleh = p_oleh)
      and (v_dari is null or a.waktu >= v_dari)
      and (v_sampai is null or a.waktu < v_sampai)
      and (v_pola is null or a.record_id ilike v_pola or a.alasan ilike v_pola)
    order by a.waktu desc, a.id desc
    limit v_per_hal offset (v_hal - 1) * v_per_hal
  ) h
  left join public.profiles p on p.id = h.oleh;

  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nama', p.nama) order by p.nama, p.id), '[]'::jsonb)
  into v_peng
  from public.profiles p
  where exists (select 1 from public.audit_log a where a.oleh = p.id);

  return jsonb_build_object('total', v_total, 'baris', v_baris, 'pengubah', v_peng);
end;
$$;

-- ---------- Detail audit ----------
-- Baris lengkap + perubahan [{kolom, lama, baru}] urut kolom tabel + nama_ref {uuid: nama}.
-- UPDATE: hanya kolom yang berubah; INSERT: semua kolom baru; DELETE: semua kolom lama.
create or replace function public.detail_audit(p_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_a         public.audit_log;
  v_perubahan jsonb;
  v_ref       jsonb;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  select * into v_a from public.audit_log where id = p_id;
  if not found then
    raise exception 'Catatan audit tidak ditemukan' using errcode = 'P0002';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('kolom', k.kolom, 'lama', v_a.data_lama -> k.kolom, 'baru', v_a.data_baru -> k.kolom)
                            order by att.attnum nulls last, k.kolom), '[]'::jsonb)
  into v_perubahan
  from jsonb_object_keys(coalesce(v_a.data_lama, '{}'::jsonb) || coalesce(v_a.data_baru, '{}'::jsonb)) as k(kolom)
  left join pg_catalog.pg_attribute att
    on att.attrelid = to_regclass('public.' || quote_ident(v_a.tabel)) and att.attname = k.kolom and not att.attisdropped
  where v_a.aksi <> 'UPDATE' or (v_a.data_lama -> k.kolom) is distinct from (v_a.data_baru -> k.kolom);

  with nilai as (
    select distinct (e.value #>> '{}')::uuid as id
    from (
      select key, value from jsonb_each(coalesce(v_a.data_lama, '{}'::jsonb))
      union all
      select key, value from jsonb_each(coalesce(v_a.data_baru, '{}'::jsonb))
    ) e
    where (e.key like '%\_id' or e.key like '%\_oleh')
      and jsonb_typeof(e.value) = 'string'
      and (e.value #>> '{}') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ), nama as (
    select n.id, p.nama from nilai n join public.profiles p on p.id = n.id
    union all
    select n.id, pr.nama from nilai n join public.produk pr on pr.id = n.id
    union all
    select n.id, 'Periode KPI ' || public.label_periode(pk.bulan, pk.tahun) from nilai n join public.periode_kpi pk on pk.id = n.id
    union all
    select n.id, 'Periode gaji ' || public.label_periode(pg.bulan, pg.tahun) from nilai n join public.periode_gaji pg on pg.id = n.id
    union all
    select n.id, o.nama_outlet from nilai n join public.outlet o on o.id = n.id
    union all
    select n.id, c.nama from nilai n join public.cek_outlet c on c.id = n.id
  )
  select coalesce(jsonb_object_agg(id::text, nama), '{}'::jsonb) into v_ref from nama;

  return jsonb_build_object(
    'id', v_a.id,
    'waktu', v_a.waktu,
    'tabel', v_a.tabel,
    'aksi', v_a.aksi,
    'record_id', v_a.record_id,
    'alasan', v_a.alasan,
    'oleh', v_a.oleh,
    'nama_pengubah', (select nama from public.profiles where id = v_a.oleh),
    'label', public._label_audit(v_a.tabel, v_a.record_id, coalesce(v_a.data_baru, v_a.data_lama)),
    'data_lama', v_a.data_lama,
    'data_baru', v_a.data_baru,
    'perubahan', v_perubahan,
    'nama_ref', v_ref
  );
end;
$$;

-- ---------- Hak eksekusi ----------
revoke all on function public.paksa_logout(uuid, text)                   from public, anon;
revoke all on function public.paksa_logout_semua(text, boolean)          from public, anon;
revoke all on function public.paksa_logout_karyawan(uuid, text)          from public, anon;
revoke all on function public.daftar_sesi_aktif()                        from public, anon;
revoke all on function public.daftar_audit(text, uuid, date, date, text, integer, integer) from public, anon;
revoke all on function public.detail_audit(bigint)                       from public, anon;

grant execute on function public.paksa_logout(uuid, text)                to authenticated;
grant execute on function public.paksa_logout_semua(text, boolean)       to authenticated;
grant execute on function public.paksa_logout_karyawan(uuid, text)       to authenticated;
grant execute on function public.daftar_sesi_aktif()                     to authenticated;
grant execute on function public.daftar_audit(text, uuid, date, date, text, integer, integer) to authenticated;
grant execute on function public.detail_audit(bigint)                    to authenticated;
