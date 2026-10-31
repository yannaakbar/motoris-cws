-- =============================================================
-- 0016_bon_stok_admin.sql
-- Menu admin Bon Stok (4.7a/b) & Lihat stok motoris (4.7d):
--   - v_stok_harian: N+ dipisah dari terjual (keputusan No. 9); sisa tetap Σ semua mutasi
--   - cek_hari_kerja: Sabtu/Minggu ditolak (keputusan No. 11)
--   - kunci_stok: advisory lock per karyawan × produk × tanggal (dipakai juga simpan rekap 4.4)
--   - generate_bon_awal: bon awal massal; yang sudah ada dilewati, bukan ditimpa
--   - simpan_bon_karyawan: ubah bon awal satu karyawan + penambahan sebagai baris baru
--     (penambahan boleh untuk produk aktif di luar bon awal, keputusan No. 20)
--   - hapus_penambahan: hapus permanen satu baris penambahan (tercatat di audit_log)
--   - simpan_sisa_pembawaan: per tanggal × produk
--   - audit: stok_mutasi & bon_stok_harian dicatat bila diubah admin
-- Semua fungsi tulis security invoker: RLS admin tetap berlaku dan audit mencatat pelaku.
-- Sisa per hari tidak boleh < 0 setelah perubahan admin. Berlaku untuk rokok & Gonusa (keputusan No. 10).
-- TODO(modul rekap 4.4/4.10): kunci bon/stok periode ditutup.
-- =============================================================

-- ---------- Posisi stok: N+ terpisah ----------
-- Kolom baru hanya boleh ditambah di akhir (create or replace view).
create or replace view public.v_stok_harian
with (security_invoker = true) as
select
  m.karyawan_id,
  m.produk_id,
  m.tanggal,
  coalesce(sum(m.qty) filter (where m.jenis = 'bon_awal'),   0)::integer as bon_awal,
  coalesce(sum(m.qty) filter (where m.jenis = 'penambahan'), 0)::integer as penambahan,
  (-coalesce(sum(m.qty) filter (where m.jenis = 'terjual'),  0))::integer as terjual,
  coalesce(sum(m.qty) filter (where m.jenis = 'koreksi'),    0)::integer as koreksi,
  coalesce(sum(m.qty), 0)::integer as sisa,
  (-coalesce(sum(m.qty) filter (where m.jenis = 'nplus'),    0))::integer as nplus
from public.stok_mutasi m
group by m.karyawan_id, m.produk_id, m.tanggal;

-- ---------- Helper ----------
create or replace function public.cek_hari_kerja(p_tanggal date)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_tanggal is null then
    raise exception 'Tanggal wajib diisi' using errcode = 'P0001';
  end if;
  if extract(isodow from p_tanggal) >= 6 then
    raise exception 'Tanggal % jatuh pada Sabtu/Minggu, bukan hari kerja', to_char(p_tanggal, 'DD-MM-YYYY')
      using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.cek_hari_kerja(date) from public, anon;
grant execute on function public.cek_hari_kerja(date) to authenticated;

-- Kunci transaksi untuk satu (karyawan, produk, tanggal). Ambil kunci dalam urutan tetap
-- (produk_id lalu karyawan_id) agar tidak terjadi deadlock antar transaksi.
create or replace function public.kunci_stok(p_karyawan_id uuid, p_produk_id uuid, p_tanggal date)
returns void
language sql
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended(concat_ws(':', 'stok', p_karyawan_id, p_produk_id, p_tanggal), 0));
$$;

revoke all on function public.kunci_stok(uuid, uuid, date) from public, anon;
grant execute on function public.kunci_stok(uuid, uuid, date) to authenticated;

-- Qty dari jsonb: wajib bilangan bulat ≥ 0 (null = tidak dikirim).
create or replace function public.qty_bon_valid(p_nilai jsonb, p_label text)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
declare
  v numeric;
begin
  if p_nilai is null or jsonb_typeof(p_nilai) = 'null' then
    return null;
  end if;
  if jsonb_typeof(p_nilai) <> 'number' then
    raise exception '%: jumlah harus angka', p_label using errcode = 'P0001';
  end if;
  v := (p_nilai #>> '{}')::numeric;
  if v < 0 or v <> trunc(v) or v > 1000000 then
    raise exception '%: jumlah harus bilangan bulat 0–1.000.000', p_label using errcode = 'P0001';
  end if;
  return v::integer;
end;
$$;

revoke all on function public.qty_bon_valid(jsonb, text) from public, anon;
grant execute on function public.qty_bon_valid(jsonb, text) to authenticated;

-- Pastikan sisa (karyawan, produk, tanggal) tidak negatif; pesan menyebut rinciannya.
create or replace function public.pastikan_sisa_stok(p_karyawan_id uuid, p_produk_id uuid, p_tanggal date)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v      record;
  v_nama text;
  v_ada_bon boolean;
begin
  select * into v from public.v_stok_harian
  where karyawan_id = p_karyawan_id and produk_id = p_produk_id and tanggal = p_tanggal;
  if found and v.sisa < 0 then
    select nama into v_nama from public.produk where id = p_produk_id;
    v_ada_bon := exists (
      select 1 from public.stok_mutasi
      where karyawan_id = p_karyawan_id and produk_id = p_produk_id and tanggal = p_tanggal and jenis = 'bon_awal'
    );
    raise exception '%', format(
      '%s: sisa menjadi %s (bon awal %s + penambahan %s − terjual %s − N+ %s%s). %s %s.',
      v_nama, v.sisa, v.bon_awal, v.penambahan, v.terjual, v.nplus,
      case when v.koreksi > 0 then format(' + koreksi %s', v.koreksi)
           when v.koreksi < 0 then format(' − koreksi %s', -v.koreksi)
           else '' end,
      case when v_ada_bon then 'Bon awal minimal' else 'Stok kurang' end,
      case when v_ada_bon then v.bon_awal - v.sisa else -v.sisa end
    ) using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.pastikan_sisa_stok(uuid, uuid, date) from public, anon;
grant execute on function public.pastikan_sisa_stok(uuid, uuid, date) to authenticated;

-- ---------- Generate bon awal ----------
-- p_items: [{produk_id, qty}] (qty per motoris); p_karyawan_ids: penerima.
-- Bon awal yang sudah ada untuk karyawan-produk-tanggal → dilewati (tidak ditimpa).
-- bon_stok_harian.qty_per_motoris = qty generate terakhir yang benar-benar membuat bon (semua dilewati → tidak diubah).
create or replace function public.generate_bon_awal(p_tanggal date, p_items jsonb, p_karyawan_ids uuid[])
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_item     record;
  v_karyawan record;
  v_produk   record;
  v_qty      integer;
  v_n        integer;
  v_baru     integer;
  v_dibuat   integer := 0;
  v_dilewati integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform public.cek_hari_kerja(p_tanggal);

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Pilih minimal satu produk' using errcode = 'P0001';
  end if;
  if coalesce(cardinality(p_karyawan_ids), 0) = 0 then
    raise exception 'Pilih minimal satu motoris penerima' using errcode = 'P0001';
  end if;
  if (select count(distinct k) from unnest(p_karyawan_ids) k) <> cardinality(p_karyawan_ids)
     or array_position(p_karyawan_ids, null) is not null then
    raise exception 'Daftar penerima tidak valid (kosong atau dobel)' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) e
    group by e ->> 'produk_id' having count(*) > 1
  ) then
    raise exception 'Satu produk muncul lebih dari sekali' using errcode = 'P0001';
  end if;

  -- Validasi penerima.
  for v_karyawan in
    select k.id, p.id as profil_id, p.nama, p.role, p.status
    from unnest(p_karyawan_ids) k(id)
    left join public.profiles p on p.id = k.id
  loop
    if v_karyawan.profil_id is null or v_karyawan.role <> 'motoris' or v_karyawan.status <> 'aktif' then
      raise exception '% bukan motoris aktif', coalesce(v_karyawan.nama, v_karyawan.id::text) using errcode = 'P0001';
    end if;
  end loop;

  -- Validasi produk & qty, lalu tulis (urut produk_id → karyawan_id untuk urutan kunci tetap).
  for v_item in
    select (e ->> 'produk_id')::uuid as produk_id, e -> 'qty' as qty
    from jsonb_array_elements(p_items) e
    order by 1
  loop
    select id, nama, is_active into v_produk from public.produk where id = v_item.produk_id;
    if not found then
      raise exception 'Produk tidak ditemukan' using errcode = 'P0002';
    end if;
    if not v_produk.is_active then
      raise exception 'Produk % nonaktif', v_produk.nama using errcode = 'P0001';
    end if;
    v_qty := public.qty_bon_valid(v_item.qty, v_produk.nama);
    if v_qty is null then
      raise exception '%: jumlah wajib diisi', v_produk.nama using errcode = 'P0001';
    end if;

    v_baru := 0;
    for v_karyawan in select k from unnest(p_karyawan_ids) k order by 1 loop
      perform public.kunci_stok(v_karyawan.k, v_item.produk_id, p_tanggal);
      insert into public.stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty)
      values (v_karyawan.k, v_item.produk_id, p_tanggal, 'bon_awal', v_qty)
      on conflict (karyawan_id, produk_id, tanggal) where jenis = 'bon_awal' do nothing;
      get diagnostics v_n = row_count;
      v_baru     := v_baru + v_n;
      v_dilewati := v_dilewati + (1 - v_n);
    end loop;
    v_dibuat := v_dibuat + v_baru;

    if v_baru > 0 then
      insert into public.bon_stok_harian (tanggal, produk_id, qty_per_motoris)
      values (p_tanggal, v_item.produk_id, v_qty)
      on conflict (tanggal, produk_id) do update set qty_per_motoris = excluded.qty_per_motoris;
    end if;
  end loop;

  return jsonb_build_object('dibuat', v_dibuat, 'dilewati', v_dilewati);
end;
$$;

revoke all on function public.generate_bon_awal(date, jsonb, uuid[]) from public, anon;
grant execute on function public.generate_bon_awal(date, jsonb, uuid[]) to authenticated;

-- ---------- Edit bon awal & penambahan satu karyawan ----------
-- p_items: [{produk_id, bon_awal?, penambahan?}]
--   bon_awal   : nilai baru (null/tidak dikirim = tidak diubah)
--   penambahan : jumlah tambahan baru (> 0 → baris stok_mutasi 'penambahan' baru; 0/null = tidak ada)
-- Penambahan boleh untuk produk aktif mana pun (keputusan No. 20): produk tanpa bon awal = bon awal 0
-- + penambahan (baris bon_awal TIDAK dibuat, agar tetap terbaca "di luar bon awal").
-- Bon awal hanya bisa diubah bila barisnya sudah ada (dibuat lewat generate). Satu galat = tidak ada yang tersimpan.
create or replace function public.simpan_bon_karyawan(p_tanggal date, p_karyawan_id uuid, p_items jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_item     record;
  v_nama     text;
  v_aktif    boolean;
  v_bon      public.stok_mutasi;
  v_bon_baru integer;
  v_tambah   integer;
  v_diubah   integer := 0;
  v_ditambah integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform public.cek_hari_kerja(p_tanggal);

  perform 1 from public.profiles where id = p_karyawan_id and role = 'motoris';
  if not found then
    raise exception 'Karyawan tidak ditemukan' using errcode = 'P0002';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Tidak ada perubahan untuk disimpan' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) e
    group by e ->> 'produk_id' having count(*) > 1
  ) then
    raise exception 'Satu produk muncul lebih dari sekali' using errcode = 'P0001';
  end if;

  for v_item in
    select (e ->> 'produk_id')::uuid as produk_id, e -> 'bon_awal' as bon_awal, e -> 'penambahan' as penambahan
    from jsonb_array_elements(p_items) e
    order by 1
  loop
    select nama, is_active into v_nama, v_aktif from public.produk where id = v_item.produk_id;
    if not found then
      raise exception 'Produk tidak ditemukan' using errcode = 'P0002';
    end if;
    v_bon_baru := public.qty_bon_valid(v_item.bon_awal, v_nama);
    v_tambah   := coalesce(public.qty_bon_valid(v_item.penambahan, v_nama), 0);
    if v_tambah > 0 and not v_aktif then
      raise exception 'Produk % nonaktif; tidak bisa ditambah', v_nama using errcode = 'P0001';
    end if;

    perform public.kunci_stok(p_karyawan_id, v_item.produk_id, p_tanggal);
    select * into v_bon from public.stok_mutasi
    where karyawan_id = p_karyawan_id and produk_id = v_item.produk_id
      and tanggal = p_tanggal and jenis = 'bon_awal'
    for update;
    if not found then
      -- Di luar bon awal: bon awal dianggap 0; mengisi bon awal > 0 harus lewat generate.
      if coalesce(v_bon_baru, 0) > 0 then
        raise exception '%: belum ada bon awal pada tanggal ini. Buat lewat Generate bon awal, atau isi sebagai penambahan.', v_nama
          using errcode = 'P0001';
      end if;
      v_bon_baru := null;
    end if;

    if v_bon_baru is not null and v_bon_baru <> v_bon.qty then
      update public.stok_mutasi set qty = v_bon_baru where id = v_bon.id;
      v_diubah := v_diubah + 1;
    end if;
    if v_tambah > 0 then
      insert into public.stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty)
      values (p_karyawan_id, v_item.produk_id, p_tanggal, 'penambahan', v_tambah);
      v_ditambah := v_ditambah + 1;
    end if;

    perform public.pastikan_sisa_stok(p_karyawan_id, v_item.produk_id, p_tanggal);
  end loop;

  return jsonb_build_object('diubah', v_diubah, 'ditambah', v_ditambah);
end;
$$;

revoke all on function public.simpan_bon_karyawan(date, uuid, jsonb) from public, anon;
grant execute on function public.simpan_bon_karyawan(date, uuid, jsonb) to authenticated;

-- ---------- Hapus satu baris penambahan ----------
create or replace function public.hapus_penambahan(p_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_baris public.stok_mutasi;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  select * into v_baris from public.stok_mutasi where id = p_id and jenis = 'penambahan';
  if not found then
    raise exception 'Penambahan tidak ditemukan (mungkin sudah dihapus)' using errcode = 'P0002';
  end if;

  perform public.kunci_stok(v_baris.karyawan_id, v_baris.produk_id, v_baris.tanggal);
  delete from public.stok_mutasi where id = p_id and jenis = 'penambahan';
  if not found then
    raise exception 'Penambahan tidak ditemukan (mungkin sudah dihapus)' using errcode = 'P0002';
  end if;

  perform public.pastikan_sisa_stok(v_baris.karyawan_id, v_baris.produk_id, v_baris.tanggal);
end;
$$;

revoke all on function public.hapus_penambahan(uuid) from public, anon;
grant execute on function public.hapus_penambahan(uuid) to authenticated;

-- ---------- Sisa Pembawaan ----------
-- p_items: [{produk_id, qty}]; hanya produk yang sudah di-generate pada tanggal itu.
create or replace function public.simpan_sisa_pembawaan(p_tanggal date, p_items jsonb)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_item   record;
  v_nama   text;
  v_qty    integer;
  v_diubah integer := 0;
  v_n      integer;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform public.cek_hari_kerja(p_tanggal);

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Tidak ada sisa pembawaan untuk disimpan' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) e
    group by e ->> 'produk_id' having count(*) > 1
  ) then
    raise exception 'Satu produk muncul lebih dari sekali' using errcode = 'P0001';
  end if;

  for v_item in
    select (e ->> 'produk_id')::uuid as produk_id, e -> 'qty' as qty
    from jsonb_array_elements(p_items) e
  loop
    select nama into v_nama from public.produk where id = v_item.produk_id;
    if not found then
      raise exception 'Produk tidak ditemukan' using errcode = 'P0002';
    end if;
    v_qty := coalesce(public.qty_bon_valid(v_item.qty, v_nama), 0);

    update public.bon_stok_harian set sisa_pembawaan = v_qty
    where tanggal = p_tanggal and produk_id = v_item.produk_id and sisa_pembawaan <> v_qty;
    get diagnostics v_n = row_count;
    if v_n = 0 and not exists (
      select 1 from public.bon_stok_harian where tanggal = p_tanggal and produk_id = v_item.produk_id
    ) then
      raise exception '%: belum ada bon pada tanggal ini', v_nama using errcode = 'P0001';
    end if;
    v_diubah := v_diubah + v_n;
  end loop;

  return v_diubah;
end;
$$;

revoke all on function public.simpan_sisa_pembawaan(date, jsonb) from public, anon;
grant execute on function public.simpan_sisa_pembawaan(date, jsonb) to authenticated;

-- ---------- Audit stok ----------
-- Sama dengan 0008, ditambah: stok_mutasi & bon_stok_harian hanya dicatat bila diubah admin
-- (mutasi terjual/N+ dari rekap motoris tidak dicatat); record_id bon_stok_harian = tanggal:produk_id.
-- stok_mutasi hanya UPDATE/DELETE: baris baru sudah membawa dibuat_oleh & dibuat_pada, dan generate
-- bon awal harian (motoris × produk) akan membuat audit_log membengkak.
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

create trigger stok_mutasi_audit after update or delete on public.stok_mutasi
  for each row execute function public.catat_audit();
create trigger bon_stok_harian_audit after insert or update or delete on public.bon_stok_harian
  for each row execute function public.catat_audit();
