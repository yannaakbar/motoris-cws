-- =============================================================
-- 0029_outlet.sql
-- Manajemen outlet (PRD 4.14, Fase 2).
--   - Kolom: dibuat_oleh (nullable; impor = null), alasan_nonaktif, dinonaktifkan_pada
--   - Kode outlet unik (tanpa beda huruf besar/kecil); kode kosong = null
--   - Koordinat wajib di dalam Indonesia (lat −11..6, lng 95..141); lat tanpa lng sudah ditolak sejak 0007
--   - foto_path wajib berpola outlet/<id>/<uuid>.jpg (object key Cloudflare R2)
--   - Hapus permanen ditolak (hapus = nonaktif), kecuali skrip migrasi app.migrasi='hapus'
--   - Audit lewat catat_audit (impor app.migrasi='impor' tidak dicatat)
--   - Fungsi admin: simpan_outlet, nonaktifkan_outlet, aktifkan_outlet, simpan_foto_outlet
--   - Fungsi baca: daftar_outlet (paginasi), daftar_titik_outlet (peta), info_outlet (filter & ringkasan)
--     Semua mengembalikan SATU jsonb agar tidak terpotong batas max-rows PostgREST (1000).
-- =============================================================

-- ---------- Kolom & constraint ----------
alter table public.outlet
  add column dibuat_oleh        uuid references public.profiles (id) default auth.uid(),
  add column alasan_nonaktif    text,
  add column dinonaktifkan_pada timestamptz;

comment on column public.outlet.dibuat_oleh is 'Admin yang menambah outlet. Null = hasil impor sheet Maping Outlet.';
comment on column public.outlet.alasan_nonaktif is 'Alasan dinonaktifkan (wajib saat nonaktif lewat aplikasi).';

alter table public.outlet
  add constraint outlet_nonaktif_lengkap
    check ((status = 'nonaktif') = (dinonaktifkan_pada is not null)),
  add constraint outlet_kode_rapi
    check (kode_outlet is null or (kode_outlet = btrim(kode_outlet) and length(kode_outlet) > 0)),
  add constraint outlet_koordinat_indonesia
    check (lat is null or (lat between -11 and 6 and lng between 95 and 141)),
  add constraint outlet_foto_path_pola
    check (foto_path is null or foto_path ~ (
      '^outlet/' || id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'));

drop index public.outlet_kode_idx;
create unique index outlet_kode_unik on public.outlet (upper(kode_outlet)) where kode_outlet is not null;
create index outlet_lat_lng_idx on public.outlet (lat, lng) where lat is not null;
create index outlet_nama_idx on public.outlet (nama_outlet);

-- ---------- Trigger pengubah ----------
-- Saat impor (koneksi DB langsung, app.migrasi='impor') diubah_pada dari sheet dipertahankan dan
-- diubah_oleh tidak diisi. Security definer karena _pintas_migrasi tidak di-grant ke authenticated.
create or replace function public.outlet_catat_pengubah()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public._pintas_migrasi() then
    new.diubah_pada := coalesce(new.diubah_pada, now());
    return new;
  end if;
  new.diubah_pada := now();
  new.diubah_oleh := coalesce(auth.uid(), new.diubah_oleh);
  return new;
end;
$$;

revoke all on function public.outlet_catat_pengubah() from public, anon, authenticated;

-- ---------- Tolak hapus permanen ----------
create or replace function public.outlet_tolak_hapus()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public._pintas_migrasi() and current_setting('app.migrasi', true) = 'hapus' then
    return old;
  end if;
  raise exception 'Outlet tidak dihapus, nonaktifkan saja' using errcode = 'P0001';
end;
$$;

revoke all on function public.outlet_tolak_hapus() from public, anon, authenticated;

create trigger outlet_tolak_hapus
  before delete on public.outlet
  for each row execute function public.outlet_tolak_hapus();

-- ---------- Audit ----------
-- Salinan catat_audit 0022 + outlet: impor tidak dicatat; update yang hanya mengubah
-- diubah_pada/diubah_oleh tidak dicatat.
create or replace function public.catat_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lama jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_baru jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row  jsonb := coalesce(v_baru, v_lama);
begin
  -- Update tanpa perubahan nilai tidak dicatat.
  if tg_op = 'UPDATE' and v_lama = v_baru then
    return null;
  end if;

  -- Outlet: impor skrip migrasi tidak dicatat; cap waktu pengubah saja tidak dihitung perubahan.
  if tg_table_name = 'outlet' then
    if public._pintas_migrasi() then
      return null;
    end if;
    if tg_op = 'UPDATE'
       and (v_lama - 'diubah_pada' - 'diubah_oleh') = (v_baru - 'diubah_pada' - 'diubah_oleh') then
      return null;
    end if;
  end if;

  -- Rekap & stok: hanya perubahan oleh admin (input harian motoris tidak dicatat).
  if tg_table_name in ('rekap_harian', 'rekap_harian_item', 'stok_mutasi', 'bon_stok_harian')
     and not public.is_admin() then
    return null;
  end if;

  -- Realisasi: hanya yang menyangkut override manual (hitung ulang otomatis tidak dicatat).
  if tg_table_name = 'realisasi_kpi'
     and not coalesce((v_baru ->> 'is_override')::boolean, false)
     and not coalesce((v_lama ->> 'is_override')::boolean, false) then
    return null;
  end if;

  insert into public.audit_log (tabel, record_id, aksi, data_lama, data_baru, alasan, oleh)
  values (
    tg_table_name,
    coalesce(
      v_row ->> 'id',
      case when tg_table_name = 'bon_stok_harian'
           then (v_row ->> 'tanggal') || ':' || (v_row ->> 'produk_id')
           when tg_table_name = 'kunci_rekap'
           then v_row ->> 'tanggal'
           else (v_row ->> 'rekap_id') || ':' || (v_row ->> 'produk_id') end
    ),
    tg_op,
    v_lama,
    v_baru,
    nullif(current_setting('app.alasan', true), ''),
    auth.uid()
  );
  return null;
end;
$$;

revoke all on function public.catat_audit() from public, anon, authenticated;

create trigger outlet_audit
  after insert or update or delete on public.outlet
  for each row execute function public.catat_audit();

-- ---------- Helper internal ----------
-- Pola LIKE aman dari input pencarian (%, _ dan \ diperlakukan sebagai huruf biasa).
create or replace function public._pola_cari(p_cari text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when nullif(btrim(p_cari), '') is null then null
    else '%' || replace(replace(replace(btrim(p_cari), '\', '\\'), '%', '\%'), '_', '\_') || '%' end;
$$;

revoke all on function public._pola_cari(text) from public, anon, authenticated;

-- ---------- Tambah / edit ----------
-- p_id null = outlet baru. p_data: zona, sektor, kode_outlet, nama_outlet, alamat_outlet, lat, lng.
-- Status dan foto tidak diubah di sini (nonaktifkan_outlet / aktifkan_outlet / simpan_foto_outlet).
create or replace function public.simpan_outlet(p_id uuid, p_data jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id     uuid;
  v_zona   text := nullif(btrim(p_data ->> 'zona'), '');
  v_sektor text := nullif(btrim(p_data ->> 'sektor'), '');
  v_kode   text := nullif(btrim(p_data ->> 'kode_outlet'), '');
  v_nama   text := nullif(btrim(p_data ->> 'nama_outlet'), '');
  v_alamat text := nullif(btrim(p_data ->> 'alamat_outlet'), '');
  v_lat    double precision;
  v_lng    double precision;
  v_pemilik text;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  if v_nama is null then
    raise exception 'Nama outlet wajib diisi' using errcode = 'P0001';
  end if;

  begin
    v_lat := nullif(p_data ->> 'lat', '')::double precision;
    v_lng := nullif(p_data ->> 'lng', '')::double precision;
  exception when invalid_text_representation then
    raise exception 'Koordinat harus berupa angka' using errcode = 'P0001';
  end;
  if (v_lat is null) <> (v_lng is null) then
    raise exception 'Latitude dan longitude harus diisi berpasangan' using errcode = 'P0001';
  end if;
  if v_lat is not null and not (v_lat between -11 and 6 and v_lng between 95 and 141) then
    raise exception 'Titik GPS di luar wilayah Indonesia (lat %, lng %)', v_lat, v_lng using errcode = 'P0001';
  end if;

  if v_kode is not null then
    select nama_outlet into v_pemilik from public.outlet
    where upper(kode_outlet) = upper(v_kode) and id is distinct from p_id;
    if found then
      raise exception 'Kode outlet % sudah dipakai oleh %', v_kode, v_pemilik using errcode = 'P0001';
    end if;
  end if;

  if p_id is null then
    insert into public.outlet (zona, sektor, kode_outlet, nama_outlet, alamat_outlet, lat, lng)
    values (v_zona, v_sektor, v_kode, v_nama, v_alamat, v_lat, v_lng)
    returning id into v_id;
  else
    update public.outlet set
      zona = v_zona, sektor = v_sektor, kode_outlet = v_kode, nama_outlet = v_nama,
      alamat_outlet = v_alamat, lat = v_lat, lng = v_lng
    where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'Outlet tidak ditemukan' using errcode = 'P0002';
    end if;
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'Kode outlet % sudah dipakai outlet lain', v_kode using errcode = '23505';
end;
$$;

revoke all on function public.simpan_outlet(uuid, jsonb) from public, anon;
grant execute on function public.simpan_outlet(uuid, jsonb) to authenticated;

-- ---------- Status ----------
create or replace function public.nonaktifkan_outlet(p_id uuid, p_alasan text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alasan text := nullif(btrim(p_alasan), '');
  v_status public.status_aktif;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  if v_alasan is null then
    raise exception 'Alasan menonaktifkan wajib diisi' using errcode = 'P0001';
  end if;
  select status into v_status from public.outlet where id = p_id for update;
  if not found then
    raise exception 'Outlet tidak ditemukan' using errcode = 'P0002';
  end if;
  if v_status = 'nonaktif' then
    raise exception 'Outlet sudah nonaktif' using errcode = 'P0001';
  end if;

  perform set_config('app.alasan', v_alasan, true);
  update public.outlet
  set status = 'nonaktif', alasan_nonaktif = v_alasan, dinonaktifkan_pada = now()
  where id = p_id;
end;
$$;

revoke all on function public.nonaktifkan_outlet(uuid, text) from public, anon;
grant execute on function public.nonaktifkan_outlet(uuid, text) to authenticated;

create or replace function public.aktifkan_outlet(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.status_aktif;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  select status into v_status from public.outlet where id = p_id for update;
  if not found then
    raise exception 'Outlet tidak ditemukan' using errcode = 'P0002';
  end if;
  if v_status = 'aktif' then
    raise exception 'Outlet sudah aktif' using errcode = 'P0001';
  end if;

  perform set_config('app.alasan', 'Diaktifkan kembali', true);
  update public.outlet
  set status = 'aktif', alasan_nonaktif = null, dinonaktifkan_pada = null
  where id = p_id;
end;
$$;

revoke all on function public.aktifkan_outlet(uuid) from public, anon;
grant execute on function public.aktifkan_outlet(uuid) to authenticated;

-- ---------- Foto ----------
-- Mengembalikan foto_path lama (null bila belum ada) agar server menghapus objek lama di R2.
create or replace function public.simpan_foto_outlet(p_id uuid, p_foto_path text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lama text;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  if p_foto_path is null or p_foto_path !~ (
    '^outlet/' || p_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$') then
    raise exception 'Path foto harus berpola outlet/<outlet_id>/<uuid>.jpg' using errcode = 'P0001';
  end if;

  select foto_path into v_lama from public.outlet where id = p_id for update;
  if not found then
    raise exception 'Outlet tidak ditemukan' using errcode = 'P0002';
  end if;

  update public.outlet set foto_path = p_foto_path where id = p_id;
  return nullif(v_lama, p_foto_path);
end;
$$;

revoke all on function public.simpan_foto_outlet(uuid, text) from public, anon;
grant execute on function public.simpan_foto_outlet(uuid, text) to authenticated;

-- ---------- Baca ----------
-- Daftar berpaginasi: {"total": n, "baris": [...]}, urut nama. p_hal mulai 1, p_per_hal 1–200.
create or replace function public.daftar_outlet(
  p_zona    text default null,
  p_sektor  text default null,
  p_status  public.status_aktif default null,
  p_cari    text default null,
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
  v_pola  text := public._pola_cari(p_cari);
  v_per   integer := least(greatest(coalesce(p_per_hal, 50), 1), 200);
  v_hal   integer := greatest(coalesce(p_hal, 1), 1);
  v_hasil jsonb;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  with cocok as (
    select o.* from public.outlet o
    where (p_zona is null or o.zona = p_zona)
      and (p_sektor is null or o.sektor = p_sektor)
      and (p_status is null or o.status = p_status)
      and (v_pola is null or o.nama_outlet ilike v_pola or o.kode_outlet ilike v_pola)
  ), halaman as (
    select * from cocok
    order by nama_outlet, kode_outlet nulls last, id
    limit v_per offset (v_hal - 1) * v_per
  )
  select jsonb_build_object(
    'total', (select count(*) from cocok),
    'baris', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', h.id, 'zona', h.zona, 'sektor', h.sektor, 'kode_outlet', h.kode_outlet,
        'nama_outlet', h.nama_outlet, 'alamat_outlet', h.alamat_outlet,
        'lat', h.lat, 'lng', h.lng, 'ada_foto', h.foto_path is not null,
        'status', h.status, 'diubah_pada', h.diubah_pada
      ) order by h.nama_outlet, h.kode_outlet nulls last, h.id)
      from halaman h), '[]'::jsonb)
  ) into v_hasil;
  return v_hasil;
end;
$$;

revoke all on function public.daftar_outlet(text, text, public.status_aktif, text, integer, integer) from public, anon;
grant execute on function public.daftar_outlet(text, text, public.status_aktif, text, integer, integer) to authenticated;

-- Titik peta: array ringkas [[id, lat, lng, nama, kode, ada_foto], ...] hanya outlet berkoordinat.
create or replace function public.daftar_titik_outlet(
  p_zona   text default null,
  p_sektor text default null,
  p_status public.status_aktif default null,
  p_cari   text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_pola  text := public._pola_cari(p_cari);
  v_hasil jsonb;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_array(
           o.id, round(o.lat::numeric, 6), round(o.lng::numeric, 6),
           o.nama_outlet, o.kode_outlet, o.foto_path is not null)), '[]'::jsonb)
  into v_hasil
  from public.outlet o
  where o.lat is not null
    and (p_zona is null or o.zona = p_zona)
    and (p_sektor is null or o.sektor = p_sektor)
    and (p_status is null or o.status = p_status)
    and (v_pola is null or o.nama_outlet ilike v_pola or o.kode_outlet ilike v_pola);
  return v_hasil;
end;
$$;

revoke all on function public.daftar_titik_outlet(text, text, public.status_aktif, text) from public, anon;
grant execute on function public.daftar_titik_outlet(text, text, public.status_aktif, text) to authenticated;

-- Pilihan filter & ringkasan:
-- {"zona": [..], "sektor": [{"zona", "sektor"}, ..], "total", "aktif", "nonaktif", "tanpa_koordinat", "tanpa_foto"}
create or replace function public.info_outlet()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_hasil jsonb;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'zona', coalesce((select jsonb_agg(z order by z)
                      from (select distinct zona z from public.outlet where zona is not null) a), '[]'::jsonb),
    'sektor', coalesce((select jsonb_agg(jsonb_build_object('zona', zona, 'sektor', sektor) order by zona nulls last, sektor)
                        from (select distinct zona, sektor from public.outlet where sektor is not null) b), '[]'::jsonb),
    'total', count(*),
    'aktif', count(*) filter (where status = 'aktif'),
    'nonaktif', count(*) filter (where status = 'nonaktif'),
    'tanpa_koordinat', count(*) filter (where lat is null),
    'tanpa_foto', count(*) filter (where foto_path is null)
  ) into v_hasil
  from public.outlet;
  return v_hasil;
end;
$$;

revoke all on function public.info_outlet() from public, anon;
grant execute on function public.info_outlet() to authenticated;
