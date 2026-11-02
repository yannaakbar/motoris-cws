-- =============================================================
-- 0024_flat_total_gudang.sql
-- Flat total gudang per produk per hari (keputusan No. 32, memperluas No. 20 & PRD 4.7a/c):
--   - produk.flat_total_gudang: angka bawaan opsional, hanya produk flat
--   - bon_stok_harian.flat_total: flat total hari itu; null = aturan lama
--   - generate_bon_awal: kunci opsional `flat_total` di p_items; qty 0 + flat total → tanpa baris bon_awal
--   - ubah_flat_total: ubah/kosongkan flat total satu tanggal × produk
--   - data_cetak_stok: Stok Awal = greatest(flat_total, Σ bon awal + Σ penambahan)
--   - tambah_produk: tambah p_flat_total_gudang
-- =============================================================

-- ---------- Kolom ----------
alter table public.produk
  add column flat_total_gudang integer,
  add constraint produk_flat_total_gudang_valid check (flat_total_gudang >= 0),
  add constraint produk_flat_total_gudang_flat check (flat_total_gudang is null or is_flat);

comment on column public.produk.flat_total_gudang is
  'Angka bawaan flat total gudang per hari (keputusan No. 32), opsional, hanya produk flat. Disalin ke bon_stok_harian.flat_total saat baris tanggal itu dibuat oleh generate bon awal; mengubahnya tidak mengubah hari yang sudah ada.';

alter table public.bon_stok_harian
  add column flat_total integer check (flat_total >= 0);

comment on column public.bon_stok_harian.flat_total is
  'Flat total yang keluar dari gudang hari itu (keputusan No. 32). null = aturan lama (flat: qty per motoris × jumlah motoris yang di-generate).';

-- p.* di view dikembangkan saat dibuat → buat ulang agar kolom flat_total_gudang ikut.
drop view public.v_produk_harga_berlaku;
create view public.v_produk_harga_berlaku
with (security_invoker = true) as
select
  p.*,
  public.harga_produk_pada(p.id, public.hari_ini_jakarta()) as harga_berlaku
from public.produk p;

-- ---------- Tambah produk ----------
drop function public.tambah_produk(
  public.kategori_produk, text, text, text, text, text, integer, boolean, integer,
  public.peran_kpi_produk, integer, bigint, date, text
);

create or replace function public.tambah_produk(
  p_kategori          public.kategori_produk,
  p_kode              text,
  p_nama              text,
  p_nama_cetak        text,
  p_sub_kategori      text,
  p_satuan            text,
  p_isi_per_bal       integer,
  p_is_flat           boolean,
  p_flat_per_motoris  integer,
  p_peran_kpi         public.peran_kpi_produk,
  p_urutan            integer,
  p_harga             bigint,
  p_berlaku_mulai     date,
  p_prioritas         text default null,
  p_flat_total_gudang integer default null
)
returns public.produk
language plpgsql
set search_path = ''
as $$
declare
  v_produk public.produk;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  insert into public.produk (
    kategori, kode, nama, nama_cetak, sub_kategori, satuan,
    isi_per_bal, is_flat, flat_per_motoris, peran_kpi, urutan, prioritas, flat_total_gudang
  )
  values (
    p_kategori, p_kode, p_nama, p_nama_cetak, p_sub_kategori, coalesce(p_satuan, 'bks'),
    p_isi_per_bal, coalesce(p_is_flat, false), p_flat_per_motoris, p_peran_kpi, coalesce(p_urutan, 0), p_prioritas,
    p_flat_total_gudang
  )
  returning * into v_produk;

  insert into public.produk_harga (produk_id, harga, berlaku_mulai)
  values (v_produk.id, p_harga, coalesce(p_berlaku_mulai, public.hari_ini_jakarta()));

  return v_produk;
end;
$$;

revoke all on function public.tambah_produk(
  public.kategori_produk, text, text, text, text, text, integer, boolean, integer,
  public.peran_kpi_produk, integer, bigint, date, text, integer
) from public, anon;
grant execute on function public.tambah_produk(
  public.kategori_produk, text, text, text, text, text, integer, boolean, integer,
  public.peran_kpi_produk, integer, bigint, date, text, integer
) to authenticated;

-- ---------- Generate bon awal ----------
-- p_items: [{produk_id, qty, flat_total?}] (qty per motoris); p_karyawan_ids: penerima.
-- Bon awal yang sudah ada untuk karyawan-produk-tanggal → dilewati (tidak ditimpa).
-- bon_stok_harian.qty_per_motoris = qty generate terakhir yang benar-benar membuat bon (semua dilewati → tidak diubah).
-- Kunci flat_total (keputusan No. 32):
--   tidak dikirim: baris tanggal itu baru → produk.flat_total_gudang; baris sudah ada → tidak berubah
--                  (termasuk yang sengaja dikosongkan lewat ubah_flat_total)
--   angka / null : disimpan apa adanya (null = kembali ke aturan lama)
-- Flat total terisi + qty 0/kosong: hanya baris bon_stok_harian; TIDAK ada baris bon_awal,
-- agar motoris tetap terbaca "di luar bon awal" (keputusan No. 20) dan mendapat stok lewat penambahan.
create or replace function public.generate_bon_awal(p_tanggal date, p_items jsonb, p_karyawan_ids uuid[])
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_item      record;
  v_karyawan  record;
  v_produk    record;
  v_qty       integer;
  v_flat      integer;
  v_ada_baris boolean;
  v_n         integer;
  v_baru      integer;
  v_dibuat    integer := 0;
  v_dilewati  integer := 0;
  v_flat_diubah integer := 0;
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
    select (e ->> 'produk_id')::uuid as produk_id, e -> 'qty' as qty,
           e ? 'flat_total' as kirim_flat, e -> 'flat_total' as flat_total
    from jsonb_array_elements(p_items) e
    order by 1
  loop
    select id, nama, is_active, is_flat, flat_total_gudang into v_produk from public.produk where id = v_item.produk_id;
    if not found then
      raise exception 'Produk tidak ditemukan' using errcode = 'P0002';
    end if;
    if not v_produk.is_active then
      raise exception 'Produk % nonaktif', v_produk.nama using errcode = 'P0001';
    end if;

    select b.flat_total, true into v_flat, v_ada_baris
    from public.bon_stok_harian b
    where b.tanggal = p_tanggal and b.produk_id = v_item.produk_id
    for update;
    v_ada_baris := coalesce(v_ada_baris, false);
    if v_item.kirim_flat then
      v_flat := public.qty_bon_valid(v_item.flat_total, v_produk.nama);
      if v_flat is not null and not v_produk.is_flat then
        raise exception '%: flat total hanya untuk produk flat', v_produk.nama using errcode = 'P0001';
      end if;
    elsif not v_ada_baris then
      v_flat := v_produk.flat_total_gudang;
    end if;

    v_qty := public.qty_bon_valid(v_item.qty, v_produk.nama);
    if v_qty is null and v_flat is null then
      raise exception '%: jumlah wajib diisi', v_produk.nama using errcode = 'P0001';
    end if;
    v_qty := coalesce(v_qty, 0);

    v_baru := 0;
    if not (v_qty = 0 and v_flat is not null) then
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
    end if;

    if v_baru > 0 then
      insert into public.bon_stok_harian (tanggal, produk_id, qty_per_motoris, flat_total)
      values (p_tanggal, v_item.produk_id, v_qty, v_flat)
      on conflict (tanggal, produk_id) do update
        set qty_per_motoris = excluded.qty_per_motoris, flat_total = excluded.flat_total;
    elsif v_flat is not null or v_ada_baris then
      -- Tanpa bon awal baru: qty_per_motoris baris lama tidak diubah.
      insert into public.bon_stok_harian (tanggal, produk_id, qty_per_motoris, flat_total)
      values (p_tanggal, v_item.produk_id, v_qty, v_flat)
      on conflict (tanggal, produk_id) do update
        set flat_total = excluded.flat_total
        where public.bon_stok_harian.flat_total is distinct from excluded.flat_total;
      get diagnostics v_n = row_count;
      v_flat_diubah := v_flat_diubah + v_n;
    end if;
  end loop;

  -- flat_diubah hanya ada bila > 0 (generate tanpa flat total mengembalikan bentuk yang sama seperti sebelumnya).
  return jsonb_build_object('dibuat', v_dibuat, 'dilewati', v_dilewati)
    || case when v_flat_diubah > 0 then jsonb_build_object('flat_diubah', v_flat_diubah) else '{}'::jsonb end;
end;
$$;

revoke all on function public.generate_bon_awal(date, jsonb, uuid[]) from public, anon;
grant execute on function public.generate_bon_awal(date, jsonb, uuid[]) to authenticated;

-- ---------- Ubah flat total satu tanggal × produk ----------
-- p_flat_total null = kembali ke aturan lama. Baris tanggal itu dibuat bila belum ada
-- (mis. produk yang hanya mendapat penambahan). Periode ditutup ditolak trigger tolak_periode_ditutup;
-- perubahan tercatat lewat trigger bon_stok_harian_audit.
create or replace function public.ubah_flat_total(p_tanggal date, p_produk_id uuid, p_flat_total integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_produk record;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform public.cek_hari_kerja(p_tanggal);

  select nama, is_flat, is_active into v_produk from public.produk where id = p_produk_id;
  if not found then
    raise exception 'Produk tidak ditemukan' using errcode = 'P0002';
  end if;

  if p_flat_total is null then
    update public.bon_stok_harian set flat_total = null
    where tanggal = p_tanggal and produk_id = p_produk_id and flat_total is not null;
    return;
  end if;

  if not v_produk.is_flat then
    raise exception '%: flat total hanya untuk produk flat', v_produk.nama using errcode = 'P0001';
  end if;
  if p_flat_total < 0 or p_flat_total > 1000000 then
    raise exception '%: flat total harus bilangan bulat 0–1.000.000', v_produk.nama using errcode = 'P0001';
  end if;
  if not v_produk.is_active and not exists (
    select 1 from public.bon_stok_harian where tanggal = p_tanggal and produk_id = p_produk_id
  ) then
    raise exception 'Produk % nonaktif', v_produk.nama using errcode = 'P0001';
  end if;

  insert into public.bon_stok_harian (tanggal, produk_id, flat_total)
  values (p_tanggal, p_produk_id, p_flat_total)
  on conflict (tanggal, produk_id) do update
    set flat_total = excluded.flat_total
    where public.bon_stok_harian.flat_total is distinct from excluded.flat_total;
end;
$$;

revoke all on function public.ubah_flat_total(date, uuid, integer) from public, anon;
grant execute on function public.ubah_flat_total(date, uuid, integer) to authenticated;

-- ---------- Cetak stok ----------
-- Per produk yang punya bon tanggal itu atau flat total terisi:
--   flat total terisi        : bagian utama walau tanpa bon awal; Stok Awal = greatest(flat_total, Σ bon awal + Σ penambahan)
--   punya bon awal & flat    : Stok Awal = qty per motoris (generate) × jumlah motoris yang punya baris bon awal
--                              (termasuk yang diubah ke 0/angka lain); penambahan tidak dihitung
--   punya bon awal & non-flat: Stok Awal = Σ bon awal + Σ penambahan
--   tanpa bon awal (No. 20)  : bagian paling bawah, Stok Awal = Σ penambahan
-- Penjualan = terjual + N+; Sisa = Stok Awal − Penjualan; Sisa Pembawaan dari bon_stok_harian.
create or replace function public.data_cetak_stok(p_tanggal date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_baris jsonb;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  if p_tanggal is null then
    raise exception 'Tanggal wajib diisi' using errcode = 'P0001';
  end if;

  with m as (
    select
      m.produk_id,
      bool_or(m.jenis in ('bon_awal', 'penambahan')) as ada_bon,
      count(distinct m.karyawan_id) filter (where m.jenis = 'bon_awal')::integer as n_bon,
      coalesce(sum(m.qty) filter (where m.jenis = 'bon_awal'), 0)::integer   as bon_awal,
      coalesce(sum(m.qty) filter (where m.jenis = 'penambahan'), 0)::integer as penambahan,
      (-coalesce(sum(m.qty) filter (where m.jenis = 'terjual'), 0))::integer as terjual,
      (-coalesce(sum(m.qty) filter (where m.jenis = 'nplus'), 0))::integer   as nplus
    from public.stok_mutasi m
    where m.tanggal = p_tanggal
    group by m.produk_id
  ),
  -- Full join: produk dengan flat total terisi tetap muncul walau belum ada mutasi sama sekali.
  a as (
    select
      produk_id,
      coalesce(m.n_bon, 0) as n_bon,
      coalesce(m.bon_awal, 0) as bon_awal,
      coalesce(m.penambahan, 0) as penambahan,
      coalesce(m.terjual, 0) as terjual,
      coalesce(m.nplus, 0) as nplus,
      coalesce(m.bon_awal, 0) + coalesce(m.penambahan, 0) as keluar,
      b.flat_total, b.qty_per_motoris as qty_harian, b.sisa_pembawaan as sisa_pembawaan_harian
    from m
    full join (select * from public.bon_stok_harian where tanggal = p_tanggal) b using (produk_id)
    where coalesce(m.ada_bon, false) or b.flat_total is not null
  ),
  s as (
    select a.*, p.kode, p.nama, coalesce(p.nama_cetak, p.nama) as label, p.kategori, p.satuan,
      p.isi_per_bal, p.urutan,
      coalesce(a.qty_harian, p.flat_per_motoris, 0) as qty_per_motoris,
      coalesce(a.sisa_pembawaan_harian, 0) as sisa_pembawaan,
      case when a.flat_total is null and a.n_bon = 0 then 'tanpa_bon_awal' when p.kategori = 'rokok' then 'rokok' else 'gonusa' end as bagian,
      (a.flat_total is not null or (a.n_bon > 0 and p.is_flat)) as flat,
      case when a.flat_total is not null then greatest(a.flat_total, a.keluar)
           when a.n_bon = 0 then a.penambahan
           when p.is_flat then coalesce(a.qty_harian, p.flat_per_motoris, 0) * a.n_bon
           else a.keluar end as stok_awal
    from a
    join public.produk p on p.id = a.produk_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'produk_id', produk_id, 'kode', kode, 'nama', nama, 'label', label, 'kategori', kategori,
      'satuan', satuan, 'isi_per_bal', isi_per_bal, 'bagian', bagian, 'flat', flat,
      'jumlah_motoris', n_bon, 'qty_per_motoris', case when flat then qty_per_motoris end,
      'bon_awal', bon_awal, 'penambahan', penambahan, 'terjual', terjual, 'nplus', nplus,
      'stok_awal', stok_awal, 'penjualan', terjual + nplus, 'sisa', stok_awal - terjual - nplus,
      'sisa_pembawaan', sisa_pembawaan,
      -- Tampilan bantu (tidak dicetak).
      'flat_total', flat_total,
      'keluar_ke_motoris', case when flat_total is not null then keluar end,
      'sisa_di_pgl',       case when flat_total is not null then greatest(flat_total - keluar, 0) end,
      'lebih_flat_total',  case when flat_total is not null then greatest(keluar - flat_total, 0) end,
      'selisih_bon_awal', case when flat and flat_total is null then stok_awal - bon_awal end,
      'bawaan_pecah', case when satuan = 'bks' then public._pecah_bks(stok_awal, isi_per_bal) end,
      'sisa_pecah',   case when satuan = 'bks' then public._pecah_bks(stok_awal - terjual - nplus, isi_per_bal) end
    ) order by case bagian when 'rokok' then 1 when 'gonusa' then 2 else 3 end, urutan, nama), '[]'::jsonb)
  into v_baris
  from s;

  return jsonb_build_object(
    'tanggal', p_tanggal,
    'rokok',          coalesce((select jsonb_agg(e) from jsonb_array_elements(v_baris) e where e ->> 'bagian' = 'rokok'), '[]'::jsonb),
    'gonusa',         coalesce((select jsonb_agg(e) from jsonb_array_elements(v_baris) e where e ->> 'bagian' = 'gonusa'), '[]'::jsonb),
    'tanpa_bon_awal', coalesce((select jsonb_agg(e) from jsonb_array_elements(v_baris) e where e ->> 'bagian' = 'tanpa_bon_awal'), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.data_cetak_stok(date) from public, anon;
grant execute on function public.data_cetak_stok(date) to authenticated;
