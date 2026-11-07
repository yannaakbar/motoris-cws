-- =============================================================
-- 0030_cek_outlet.sql
-- Cek outlet (PRD 4.15, khusus admin). Keputusan No. 37.
--   - cek_outlet_item: kolom akurasi_gps_m & keterangan_gps; pola foto outlet/<outlet_id>/<uuid>.jpg;
--     item 'belum' tanpa foto/GPS
--   - RLS: admin hanya SELECT langsung; semua penulisan lewat fungsi security definer di bawah
--   - Audit: catat_audit pada cek_outlet & cek_outlet_item (perubahan urutan saja tidak dicatat)
--   - Fungsi admin: buat_cek_outlet, ubah_cek_outlet, tambah_outlet_cek, hapus_item_cek,
--     simpan_urutan_cek, catat_hasil_cek (termasuk koreksi beralasan), selesaikan_cek,
--     buka_kembali_cek, hapus_cek_outlet, foto_masih_dipakai
--   - Fungsi baca (satu jsonb, tidak terpotong max-rows 1000): daftar_cek_outlet,
--     detail_cek_outlet, riwayat_cek_outlet
--   - Batas 100 outlet per daftar. Outlet wajib aktif & berkoordinat saat masuk daftar.
--   - Daftar 'selesai' terkunci sampai dibuka kembali.
-- =============================================================

-- ---------- Kolom & constraint ----------
alter table public.cek_outlet_item
  add column akurasi_gps_m  integer,
  add column keterangan_gps text;

comment on column public.cek_outlet_item.akurasi_gps_m is 'Akurasi GPS HP admin saat simpan hasil cek (meter).';
comment on column public.cek_outlet_item.keterangan_gps is 'Alasan tanpa GPS (mis. izin lokasi ditolak). Hanya diisi bila lat/lng kosong.';

alter table public.cek_outlet
  add constraint cek_outlet_nama_panjang check (length(nama) <= 100);

alter table public.cek_outlet_item
  add constraint cek_outlet_item_koordinat_lengkap check ((lat is null) = (lng is null)),
  add constraint cek_outlet_item_gps_rapi check (
    (keterangan_gps is null or lat is null)
    and (akurasi_gps_m is null or (lat is not null and akurasi_gps_m >= 0))),
  add constraint cek_outlet_item_belum_kosong check (
    status <> 'belum'
    or (foto_path is null and lat is null and keterangan_gps is null and dicek_oleh is null)),
  add constraint cek_outlet_item_foto_path_pola
    check (foto_path is null or foto_path ~ (
      '^outlet/' || outlet_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'));

create index cek_outlet_item_foto_idx on public.cek_outlet_item (foto_path) where foto_path is not null;
create index outlet_foto_idx on public.outlet (foto_path) where foto_path is not null;

-- ---------- RLS: tulis hanya lewat fungsi ----------
drop policy cek_outlet_admin on public.cek_outlet;
drop policy cek_outlet_item_admin on public.cek_outlet_item;

create policy cek_outlet_admin_select on public.cek_outlet
  for select to authenticated using ((select public.is_admin()));
create policy cek_outlet_item_admin_select on public.cek_outlet_item
  for select to authenticated using ((select public.is_admin()));

revoke insert, update, delete, truncate on public.cek_outlet, public.cek_outlet_item from anon, authenticated;

-- ---------- Audit ----------
-- Salinan catat_audit 0029 + cek_outlet_item: update yang hanya mengubah urutan tidak dicatat.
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

  -- Cek outlet: susun ulang urutan kunjungan tidak dicatat.
  if tg_table_name = 'cek_outlet_item' and tg_op = 'UPDATE'
     and (v_lama - 'urutan') = (v_baru - 'urutan') then
    return null;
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

create trigger cek_outlet_audit
  after insert or update or delete on public.cek_outlet
  for each row execute function public.catat_audit();

create trigger cek_outlet_item_audit
  after insert or update or delete on public.cek_outlet_item
  for each row execute function public.catat_audit();

-- ---------- Helper internal ----------
-- Jarak garis lurus (haversine) dalam meter, dibulatkan. Null bila salah satu titik kosong.
create or replace function public._jarak_m(p_lat1 double precision, p_lng1 double precision,
                                           p_lat2 double precision, p_lng2 double precision)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case when p_lat1 is null or p_lat2 is null then null else
    round(2 * 6371000 * asin(sqrt(
      power(sin(radians(p_lat2 - p_lat1) / 2), 2)
      + cos(radians(p_lat1)) * cos(radians(p_lat2)) * power(sin(radians(p_lng2 - p_lng1) / 2), 2))))::integer
  end;
$$;

revoke all on function public._jarak_m(double precision, double precision, double precision, double precision)
  from public, anon, authenticated;

-- "A, B, C dan 3 lainnya" (maksimal 10 nama).
create or replace function public._gabung_nama(p_nama text[])
returns text
language sql
immutable
set search_path = ''
as $$
  select array_to_string(p_nama[1:10], ', ')
         || case when coalesce(array_length(p_nama, 1), 0) > 10
                 then ' dan ' || (array_length(p_nama, 1) - 10) || ' lainnya' else '' end;
$$;

revoke all on function public._gabung_nama(text[]) from public, anon, authenticated;

-- Hapus null & duplikat, pertahankan urutan kemunculan pertama.
create or replace function public._uuid_unik(p_ids uuid[])
returns uuid[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(id order by ord), '{}')
  from (select id, min(ord) as ord from unnest(p_ids) with ordinality u(id, ord)
        where id is not null group by id) x;
$$;

revoke all on function public._uuid_unik(uuid[]) from public, anon, authenticated;

-- Kunci baris daftar cek (for update). Daftar selesai ditolak kecuali p_boleh_selesai.
create or replace function public._kunci_cek(p_cek_id uuid, p_boleh_selesai boolean default false)
returns public.cek_outlet
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.cek_outlet;
begin
  select * into v from public.cek_outlet where id = p_cek_id for update;
  if not found then
    raise exception 'Daftar cek tidak ditemukan' using errcode = 'P0002';
  end if;
  if v.status = 'selesai' and not p_boleh_selesai then
    raise exception 'Daftar cek sudah selesai. Buka kembali daftar dulu' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

revoke all on function public._kunci_cek(uuid, boolean) from public, anon, authenticated;

-- Status otomatis selama belum selesai: rencana (0 item dicek) / berjalan (≥ 1).
create or replace function public._status_cek(p_cek_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_baru public.status_cek_outlet := case
    when exists (select 1 from public.cek_outlet_item where cek_outlet_id = p_cek_id and status <> 'belum')
    then 'berjalan'::public.status_cek_outlet else 'rencana'::public.status_cek_outlet end;
begin
  update public.cek_outlet set status = v_baru
  where id = p_cek_id and status <> 'selesai' and status <> v_baru;
end;
$$;

revoke all on function public._status_cek(uuid) from public, anon, authenticated;

-- Outlet yang masuk daftar wajib ada, aktif, dan bertitik GPS (PRD 4.14).
create or replace function public._cek_outlet_layak(p_ids uuid[])
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_hilang   integer;
  v_nonaktif text[];
  v_tanpa    text[];
  v_pesan    text[] := '{}';
begin
  select count(*) filter (where o.id is null),
         array_agg(o.nama_outlet order by o.nama_outlet) filter (where o.status = 'nonaktif'),
         array_agg(o.nama_outlet order by o.nama_outlet) filter (where o.status = 'aktif' and o.lat is null)
  into v_hilang, v_nonaktif, v_tanpa
  from unnest(p_ids) u(id)
  left join public.outlet o on o.id = u.id;

  if v_nonaktif is not null then
    v_pesan := v_pesan || ('nonaktif: ' || public._gabung_nama(v_nonaktif));
  end if;
  if v_tanpa is not null then
    v_pesan := v_pesan || ('tanpa titik GPS: ' || public._gabung_nama(v_tanpa));
  end if;
  if v_hilang > 0 then
    v_pesan := v_pesan || (v_hilang || ' outlet tidak ditemukan');
  end if;
  if cardinality(v_pesan) > 0 then
    raise exception 'Outlet tidak bisa masuk daftar cek — %', array_to_string(v_pesan, '; ') using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public._cek_outlet_layak(uuid[]) from public, anon, authenticated;

create or replace function public._nama_cek_valid(p_nama text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := nullif(btrim(p_nama), '');
begin
  if v is null then
    raise exception 'Nama daftar cek wajib diisi' using errcode = 'P0001';
  end if;
  if length(v) > 100 then
    raise exception 'Nama daftar cek maksimal 100 karakter' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

revoke all on function public._nama_cek_valid(text) from public, anon, authenticated;

-- ---------- Buat / ubah daftar ----------
-- Urutan awal = urutan p_outlet_ids. Duplikat dibuang. 1–100 outlet.
create or replace function public.buat_cek_outlet(p_nama text, p_tanggal_rencana date, p_outlet_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nama text;
  v_ids  uuid[] := public._uuid_unik(p_outlet_ids);
  v_id   uuid;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  v_nama := public._nama_cek_valid(p_nama);
  if p_tanggal_rencana is null then
    raise exception 'Tanggal rencana wajib diisi' using errcode = 'P0001';
  end if;
  if cardinality(v_ids) = 0 then
    raise exception 'Pilih minimal 1 outlet' using errcode = 'P0001';
  end if;
  if cardinality(v_ids) > 100 then
    raise exception 'Maksimal 100 outlet per daftar cek (dipilih %)', cardinality(v_ids) using errcode = 'P0001';
  end if;
  perform public._cek_outlet_layak(v_ids);

  insert into public.cek_outlet (nama, tanggal_rencana, dibuat_oleh)
  values (v_nama, p_tanggal_rencana, auth.uid())
  returning id into v_id;

  insert into public.cek_outlet_item (cek_outlet_id, outlet_id, urutan)
  select v_id, u.id, u.ord from unnest(v_ids) with ordinality u(id, ord);
  return v_id;
end;
$$;

revoke all on function public.buat_cek_outlet(text, date, uuid[]) from public, anon;
grant execute on function public.buat_cek_outlet(text, date, uuid[]) to authenticated;

create or replace function public.ubah_cek_outlet(p_cek_id uuid, p_nama text, p_tanggal_rencana date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nama text;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  v_nama := public._nama_cek_valid(p_nama);
  if p_tanggal_rencana is null then
    raise exception 'Tanggal rencana wajib diisi' using errcode = 'P0001';
  end if;
  perform public._kunci_cek(p_cek_id);
  update public.cek_outlet set nama = v_nama, tanggal_rencana = p_tanggal_rencana
  where id = p_cek_id and (nama, tanggal_rencana) is distinct from (v_nama, p_tanggal_rencana);
end;
$$;

revoke all on function public.ubah_cek_outlet(uuid, text, date) from public, anon;
grant execute on function public.ubah_cek_outlet(uuid, text, date) to authenticated;

-- Outlet yang sudah ada di daftar dilewati. Mengembalikan jumlah yang benar-benar ditambah.
create or replace function public.tambah_outlet_cek(p_cek_id uuid, p_outlet_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids   uuid[];
  v_ada   integer;
  v_akhir integer;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform public._kunci_cek(p_cek_id);

  select coalesce(array_agg(u.id order by u.ord), '{}') into v_ids
  from unnest(public._uuid_unik(p_outlet_ids)) with ordinality u(id, ord)
  where not exists (select 1 from public.cek_outlet_item i where i.cek_outlet_id = p_cek_id and i.outlet_id = u.id);
  if cardinality(v_ids) = 0 then
    return 0;
  end if;

  select count(*), coalesce(max(urutan), 0) into v_ada, v_akhir
  from public.cek_outlet_item where cek_outlet_id = p_cek_id;
  if v_ada + cardinality(v_ids) > 100 then
    raise exception 'Maksimal 100 outlet per daftar cek (sudah %, ditambah %)', v_ada, cardinality(v_ids)
      using errcode = 'P0001';
  end if;
  perform public._cek_outlet_layak(v_ids);

  insert into public.cek_outlet_item (cek_outlet_id, outlet_id, urutan)
  select p_cek_id, u.id, v_akhir + u.ord from unnest(v_ids) with ordinality u(id, ord);
  return cardinality(v_ids);
end;
$$;

revoke all on function public.tambah_outlet_cek(uuid, uuid[]) from public, anon;
grant execute on function public.tambah_outlet_cek(uuid, uuid[]) to authenticated;

-- Hanya item 'belum'. Daftar minimal tetap berisi 1 outlet. Urutan dirapikan 1..n.
create or replace function public.hapus_item_cek(p_cek_id uuid, p_item_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids    uuid[] := public._uuid_unik(p_item_ids);
  v_sudah  text[];
  v_cocok  integer;
  v_total  integer;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform public._kunci_cek(p_cek_id);
  if cardinality(v_ids) = 0 then
    return;
  end if;

  select count(*), array_agg(o.nama_outlet order by o.nama_outlet) filter (where i.status <> 'belum')
  into v_cocok, v_sudah
  from public.cek_outlet_item i join public.outlet o on o.id = i.outlet_id
  where i.cek_outlet_id = p_cek_id and i.id = any (v_ids);
  if v_cocok <> cardinality(v_ids) then
    raise exception 'Outlet tidak ada di daftar cek ini' using errcode = 'P0001';
  end if;
  if v_sudah is not null then
    raise exception 'Outlet yang sudah dicek tidak bisa dihapus dari daftar: %', public._gabung_nama(v_sudah)
      using errcode = 'P0001';
  end if;
  select count(*) into v_total from public.cek_outlet_item where cek_outlet_id = p_cek_id;
  if v_total = cardinality(v_ids) then
    raise exception 'Daftar cek minimal berisi 1 outlet. Hapus daftarnya bila tidak dipakai' using errcode = 'P0001';
  end if;

  delete from public.cek_outlet_item where cek_outlet_id = p_cek_id and id = any (v_ids);
  update public.cek_outlet_item i set urutan = r.no
  from (select id, row_number() over (order by urutan, id) as no
        from public.cek_outlet_item where cek_outlet_id = p_cek_id) r
  where i.id = r.id and i.urutan <> r.no;
end;
$$;

revoke all on function public.hapus_item_cek(uuid, uuid[]) from public, anon;
grant execute on function public.hapus_item_cek(uuid, uuid[]) to authenticated;

-- p_item_ids = SEMUA item daftar tepat satu kali; urutan menjadi 1..n sesuai array.
create or replace function public.simpan_urutan_cek(p_cek_id uuid, p_item_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total integer;
  v_unik  integer;
  v_cocok integer;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform public._kunci_cek(p_cek_id);

  select count(*) into v_total from public.cek_outlet_item where cek_outlet_id = p_cek_id;
  select count(distinct u.id) into v_unik from unnest(p_item_ids) u(id) where u.id is not null;
  select count(*) into v_cocok from public.cek_outlet_item
  where cek_outlet_id = p_cek_id and id = any (p_item_ids);
  if coalesce(cardinality(p_item_ids), 0) <> v_total or v_unik <> v_total or v_cocok <> v_total then
    raise exception 'Urutan tidak valid: harus memuat semua outlet di daftar tepat satu kali' using errcode = 'P0001';
  end if;

  update public.cek_outlet_item i set urutan = u.ord
  from unnest(p_item_ids) with ordinality u(id, ord)
  where i.id = u.id and i.urutan <> u.ord;
end;
$$;

revoke all on function public.simpan_urutan_cek(uuid, uuid[]) from public, anon;
grant execute on function public.simpan_urutan_cek(uuid, uuid[]) to authenticated;

-- ---------- Catat hasil cek ----------
-- Item 'belum' → hasil pertama (alasan tidak perlu). Item yang sudah dicek → koreksi, alasan wajib;
-- koreksi boleh mengembalikan ke 'belum' (hasil dikosongkan).
-- Foto (outlet/<outlet_id>/<uuid>.jpg): cek pertama selalu jadi foto utama outlet; koreksi dengan foto
-- baru jadi foto utama hanya bila foto utama outlet sekarang = foto item lama atau outlet belum berfoto
-- (koreksi daftar lama tidak menimpa foto yang lebih baru).
-- Hasil: {"foto_lama": [path...], "foto_utama": bool}. foto_lama = path yang tidak lagi dirujuk OLEH
-- BARIS INI; server tetap wajib memanggil foto_masih_dipakai sebelum menghapus objek R2.
create or replace function public.catat_hasil_cek(
  p_item_id        uuid,
  p_status         public.status_item_cek,
  p_catatan        text,
  p_foto_path      text,
  p_lat            double precision,
  p_lng            double precision,
  p_akurasi_m      integer,
  p_keterangan_gps text,
  p_alasan         text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cek_id    uuid;
  v_cek       public.cek_outlet;
  v_item      public.cek_outlet_item;
  v_koreksi   boolean;
  v_alasan    text := nullif(btrim(p_alasan), '');
  v_catatan   text := nullif(btrim(p_catatan), '');
  v_ket       text;
  v_akurasi   integer;
  v_foto      text;
  v_foto_out  text;
  v_utama     boolean := false;
  v_lama      text[] := '{}';
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  select cek_outlet_id into v_cek_id from public.cek_outlet_item where id = p_item_id;
  if not found then
    raise exception 'Outlet di daftar cek tidak ditemukan' using errcode = 'P0002';
  end if;
  v_cek := public._kunci_cek(v_cek_id);
  select * into v_item from public.cek_outlet_item where id = p_item_id for update;

  v_koreksi := v_item.status <> 'belum';
  if p_status is null or (p_status = 'belum' and not v_koreksi) then
    raise exception 'Pilih status hasil cek' using errcode = 'P0001';
  end if;
  if v_koreksi and v_alasan is null then
    raise exception 'Alasan koreksi wajib diisi' using errcode = 'P0001';
  end if;
  if length(v_catatan) > 500 then
    raise exception 'Catatan temuan maksimal 500 karakter' using errcode = 'P0001';
  end if;
  perform set_config('app.alasan', coalesce(v_alasan, 'Cek outlet: ' || v_cek.nama), true);

  -- Koreksi ke 'belum': hasil dikosongkan. Foto utama outlet tidak diubah.
  if p_status = 'belum' then
    update public.cek_outlet_item set
      status = 'belum', catatan_temuan = null, foto_path = null, lat = null, lng = null,
      akurasi_gps_m = null, keterangan_gps = null, dicek_pada = null, dicek_oleh = null
    where id = p_item_id;
    perform public._status_cek(v_cek_id);
    return jsonb_build_object('foto_lama', to_jsonb(array_remove(array[v_item.foto_path], null)), 'foto_utama', false);
  end if;

  if p_foto_path is not null and p_foto_path !~ (
    '^outlet/' || v_item.outlet_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$') then
    raise exception 'Path foto harus berpola outlet/<outlet_id>/<uuid>.jpg' using errcode = 'P0001';
  end if;

  if (p_lat is null) <> (p_lng is null) then
    raise exception 'Latitude dan longitude harus diisi berpasangan' using errcode = 'P0001';
  end if;
  if p_lat is not null and not (p_lat between -11 and 6 and p_lng between 95 and 141) then
    raise exception 'Lokasi GPS di luar wilayah Indonesia (lat %, lng %)', p_lat, p_lng using errcode = 'P0001';
  end if;
  if p_lat is null then
    v_ket := left(coalesce(nullif(btrim(p_keterangan_gps), ''), 'Tanpa GPS'), 200);
  else
    v_akurasi := case when p_akurasi_m is null or p_akurasi_m < 0 then null else p_akurasi_m end;
  end if;

  -- Foto: tanpa foto baru = foto item lama dipertahankan.
  v_foto := coalesce(p_foto_path, v_item.foto_path);
  if p_foto_path is not null and p_foto_path is distinct from v_item.foto_path then
    if v_item.foto_path is not null then
      v_lama := v_lama || v_item.foto_path;
    end if;
    select foto_path into v_foto_out from public.outlet where id = v_item.outlet_id for update;
    v_utama := not v_koreksi or v_foto_out is null or v_foto_out = v_item.foto_path;
    if v_utama and v_foto_out is distinct from p_foto_path then
      if v_foto_out is not null then
        v_lama := v_lama || v_foto_out;
      end if;
      update public.outlet set foto_path = p_foto_path where id = v_item.outlet_id;
    end if;
  end if;

  update public.cek_outlet_item set
    status = p_status, catatan_temuan = v_catatan, foto_path = v_foto,
    lat = p_lat, lng = p_lng, akurasi_gps_m = v_akurasi, keterangan_gps = v_ket,
    dicek_pada = now(), dicek_oleh = auth.uid()
  where id = p_item_id;
  perform public._status_cek(v_cek_id);

  return jsonb_build_object(
    'foto_lama', coalesce((select jsonb_agg(distinct x) from unnest(v_lama) x where x is distinct from p_foto_path), '[]'::jsonb),
    'foto_utama', v_utama);
end;
$$;

revoke all on function public.catat_hasil_cek(uuid, public.status_item_cek, text, text, double precision,
  double precision, integer, text, text) from public, anon;
grant execute on function public.catat_hasil_cek(uuid, public.status_item_cek, text, text, double precision,
  double precision, integer, text, text) to authenticated;

-- ---------- Aturan foto R2 (4.14 & 4.15) ----------
-- Objek R2 hanya boleh dihapus bila path-nya tidak dirujuk outlet.foto_path maupun cek_outlet_item.foto_path.
create or replace function public.foto_masih_dipakai(p_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  return p_path is not null and (
    exists (select 1 from public.outlet where foto_path = p_path)
    or exists (select 1 from public.cek_outlet_item where foto_path = p_path));
end;
$$;

revoke all on function public.foto_masih_dipakai(text) from public, anon;
grant execute on function public.foto_masih_dipakai(text) to authenticated;

-- ---------- Status daftar ----------
create or replace function public.selesaikan_cek(p_cek_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform public._kunci_cek(p_cek_id);
  update public.cek_outlet set status = 'selesai' where id = p_cek_id;
end;
$$;

revoke all on function public.selesaikan_cek(uuid) from public, anon;
grant execute on function public.selesaikan_cek(uuid) to authenticated;

create or replace function public.buka_kembali_cek(p_cek_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.cek_outlet;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  v := public._kunci_cek(p_cek_id, true);
  if v.status <> 'selesai' then
    raise exception 'Daftar cek belum selesai' using errcode = 'P0001';
  end if;
  update public.cek_outlet set status = case
    when exists (select 1 from public.cek_outlet_item where cek_outlet_id = p_cek_id and status <> 'belum')
    then 'berjalan'::public.status_cek_outlet else 'rencana'::public.status_cek_outlet end
  where id = p_cek_id;
end;
$$;

revoke all on function public.buka_kembali_cek(uuid) from public, anon;
grant execute on function public.buka_kembali_cek(uuid) to authenticated;

-- Hanya bila belum ada item yang dicek (item ikut terhapus, tercatat di audit).
create or replace function public.hapus_cek_outlet(p_cek_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform public._kunci_cek(p_cek_id, true);
  if exists (select 1 from public.cek_outlet_item where cek_outlet_id = p_cek_id and status <> 'belum') then
    raise exception 'Daftar cek yang sudah punya hasil cek tidak bisa dihapus' using errcode = 'P0001';
  end if;
  perform set_config('app.alasan', 'Hapus daftar cek', true);
  delete from public.cek_outlet where id = p_cek_id;
end;
$$;

revoke all on function public.hapus_cek_outlet(uuid) from public, anon;
grant execute on function public.hapus_cek_outlet(uuid) to authenticated;

-- ---------- Baca ----------
-- [{id, nama, tanggal_rencana, status, dibuat_oleh_nama, dibuat_pada, total, dikunjungi,
--   sudah_dicek, tutup, tidak_ditemukan}], urut tanggal rencana terbaru.
create or replace function public.daftar_cek_outlet(p_status public.status_cek_outlet default null)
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
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'nama', c.nama, 'tanggal_rencana', c.tanggal_rencana, 'status', c.status,
           'dibuat_oleh_nama', p.nama, 'dibuat_pada', c.dibuat_pada,
           'total', h.total, 'dikunjungi', h.total - h.belum,
           'sudah_dicek', h.sudah_dicek, 'tutup', h.tutup, 'tidak_ditemukan', h.tidak_ditemukan)
         order by c.tanggal_rencana desc, c.dibuat_pada desc), '[]'::jsonb)
  into v_hasil
  from public.cek_outlet c
  left join public.profiles p on p.id = c.dibuat_oleh
  cross join lateral (
    select count(*) as total,
           count(*) filter (where i.status = 'belum') as belum,
           count(*) filter (where i.status = 'sudah_dicek') as sudah_dicek,
           count(*) filter (where i.status = 'tutup') as tutup,
           count(*) filter (where i.status = 'tidak_ditemukan') as tidak_ditemukan
    from public.cek_outlet_item i where i.cek_outlet_id = c.id) h
  where p_status is null or c.status = p_status;
  return v_hasil;
end;
$$;

revoke all on function public.daftar_cek_outlet(public.status_cek_outlet) from public, anon;
grant execute on function public.daftar_cek_outlet(public.status_cek_outlet) to authenticated;

-- {cek: {...}, item: [{..., outlet: {...}}]} urut urutan. jarak_m = jarak lokasi cek ke titik outlet.
create or replace function public.detail_cek_outlet(p_cek_id uuid)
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
    'cek', jsonb_build_object(
      'id', c.id, 'nama', c.nama, 'tanggal_rencana', c.tanggal_rencana, 'status', c.status,
      'dibuat_oleh_nama', p.nama, 'dibuat_pada', c.dibuat_pada, 'diubah_pada', c.diubah_pada),
    'item', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'urutan', i.urutan, 'status', i.status, 'catatan_temuan', i.catatan_temuan,
        'foto_path', i.foto_path, 'lat', i.lat, 'lng', i.lng, 'akurasi_gps_m', i.akurasi_gps_m,
        'keterangan_gps', i.keterangan_gps, 'dicek_pada', i.dicek_pada, 'dicek_oleh_nama', pc.nama,
        'jarak_m', public._jarak_m(i.lat, i.lng, o.lat, o.lng),
        'outlet', jsonb_build_object(
          'id', o.id, 'nama_outlet', o.nama_outlet, 'kode_outlet', o.kode_outlet, 'zona', o.zona,
          'sektor', o.sektor, 'alamat_outlet', o.alamat_outlet, 'lat', o.lat, 'lng', o.lng,
          'status', o.status, 'foto_path', o.foto_path))
        order by i.urutan, i.id)
      from public.cek_outlet_item i
      join public.outlet o on o.id = i.outlet_id
      left join public.profiles pc on pc.id = i.dicek_oleh
      where i.cek_outlet_id = c.id), '[]'::jsonb))
  into v_hasil
  from public.cek_outlet c
  left join public.profiles p on p.id = c.dibuat_oleh
  where c.id = p_cek_id;
  if v_hasil is null then
    raise exception 'Daftar cek tidak ditemukan' using errcode = 'P0002';
  end if;
  return v_hasil;
end;
$$;

revoke all on function public.detail_cek_outlet(uuid) from public, anon;
grant execute on function public.detail_cek_outlet(uuid) to authenticated;

-- Riwayat hasil cek satu outlet (50 terbaru): [{id, cek: {id, nama, tanggal_rencana}, status, ...}].
create or replace function public.riwayat_cek_outlet(p_outlet_id uuid)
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
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'cek', jsonb_build_object('id', r.cek_id, 'nama', r.cek_nama, 'tanggal_rencana', r.tanggal_rencana),
           'status', r.status, 'catatan_temuan', r.catatan_temuan, 'foto_path', r.foto_path,
           'dicek_pada', r.dicek_pada, 'dicek_oleh_nama', r.dicek_oleh_nama, 'jarak_m', r.jarak_m,
           'akurasi_gps_m', r.akurasi_gps_m, 'keterangan_gps', r.keterangan_gps)
         order by r.dicek_pada desc, r.id), '[]'::jsonb)
  into v_hasil
  from (
    select i.id, c.id as cek_id, c.nama as cek_nama, c.tanggal_rencana, i.status, i.catatan_temuan,
           i.foto_path, i.dicek_pada, pc.nama as dicek_oleh_nama, i.akurasi_gps_m, i.keterangan_gps,
           public._jarak_m(i.lat, i.lng, o.lat, o.lng) as jarak_m
    from public.cek_outlet_item i
    join public.cek_outlet c on c.id = i.cek_outlet_id
    join public.outlet o on o.id = i.outlet_id
    left join public.profiles pc on pc.id = i.dicek_oleh
    where i.outlet_id = p_outlet_id and i.status <> 'belum'
    order by i.dicek_pada desc, i.id
    limit 50
  ) r;
  return v_hasil;
end;
$$;

revoke all on function public.riwayat_cek_outlet(uuid) from public, anon;
grant execute on function public.riwayat_cek_outlet(uuid) to authenticated;
