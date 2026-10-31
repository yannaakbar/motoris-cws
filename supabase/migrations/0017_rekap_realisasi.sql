-- =============================================================
-- 0017_rekap_realisasi.sql
-- Rekap harian (4.4) & Realisasi KPI (4.10):
--   - realisasi_kpi: 6 KPI menjadi integer (keputusan No. 18)
--   - produk.prioritas p1/p2 untuk rokok (keputusan No. 23)
--   - rekap_harian: soft delete (data bernilai uang tidak dihapus permanen)
--   - _simpan_rekap (internal): validasi, item + harga snapshot, mutasi terjual/N+, cek stok,
--     hitung ulang realisasi — dipakai wrapper motoris (simpan_rekap_harian) & admin (koreksi_rekap)
--   - hapus_rekap: soft delete + kembalikan stok
--   - _hitung_realisasi / hitung_ulang_realisasi, override_realisasi, batalkan_override
--   - trigger hitung ulang saat target atau tanggal periode berubah
--   - kunci periode ditutup di level tabel (menutup TODO 0015)
-- Keputusan: No. 9, 10, 11, 14, 15, 18, 20, 21, 22, 23.
-- =============================================================

-- ---------- Realisasi: bilangan bulat ----------
alter table public.realisasi_kpi
  alter column ec_p1  type integer using round(ec_p1)::integer,
  alter column ec_p2  type integer using round(ec_p2)::integer,
  alter column ec_gdp type integer using round(ec_gdp)::integer,
  alter column omset  type integer using round(omset)::integer,
  alter column call   type integer using round(call)::integer,
  alter column kopi   type integer using round(kopi)::integer;

comment on table public.realisasi_kpi is
  'Dihitung server dari rekap_harian (tidak terhapus) dalam rentang periode. EC P1/P2/GDP, Omset, Call = round(total ÷ HK aktual), setengah ke atas (keputusan No. 18); Kopi = total QTY; status dihitung server.';

-- ---------- Produk: prioritas P1/P2 (hanya rokok) ----------
alter table public.produk
  add column prioritas text,
  add constraint produk_prioritas_valid check (prioritas in ('p1', 'p2')),
  add constraint produk_prioritas_rokok check (prioritas is null or kategori = 'rokok');

comment on column public.produk.prioritas is 'p1 = brand Prioritas 1, p2 = Prioritas 2 (label form rekap & laporan). EC P1/P2 tetap diisi manual (keputusan No. 23).';

-- p.* di view dikembangkan saat dibuat → buat ulang agar kolom prioritas ikut.
drop view public.v_produk_harga_berlaku;
create view public.v_produk_harga_berlaku
with (security_invoker = true) as
select
  p.*,
  public.harga_produk_pada(p.id, public.hari_ini_jakarta()) as harga_berlaku
from public.produk p;

drop function public.tambah_produk(
  public.kategori_produk, text, text, text, text, text, integer, boolean, integer,
  public.peran_kpi_produk, integer, bigint, date
);

create or replace function public.tambah_produk(
  p_kategori         public.kategori_produk,
  p_kode             text,
  p_nama             text,
  p_nama_cetak       text,
  p_sub_kategori     text,
  p_satuan           text,
  p_isi_per_bal      integer,
  p_is_flat          boolean,
  p_flat_per_motoris integer,
  p_peran_kpi        public.peran_kpi_produk,
  p_urutan           integer,
  p_harga            bigint,
  p_berlaku_mulai    date,
  p_prioritas        text default null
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
    isi_per_bal, is_flat, flat_per_motoris, peran_kpi, urutan, prioritas
  )
  values (
    p_kategori, p_kode, p_nama, p_nama_cetak, p_sub_kategori, coalesce(p_satuan, 'bks'),
    p_isi_per_bal, coalesce(p_is_flat, false), p_flat_per_motoris, p_peran_kpi, coalesce(p_urutan, 0), p_prioritas
  )
  returning * into v_produk;

  insert into public.produk_harga (produk_id, harga, berlaku_mulai)
  values (v_produk.id, p_harga, coalesce(p_berlaku_mulai, public.hari_ini_jakarta()));

  return v_produk;
end;
$$;

revoke all on function public.tambah_produk(
  public.kategori_produk, text, text, text, text, text, integer, boolean, integer,
  public.peran_kpi_produk, integer, bigint, date, text
) from public, anon;
grant execute on function public.tambah_produk(
  public.kategori_produk, text, text, text, text, text, integer, boolean, integer,
  public.peran_kpi_produk, integer, bigint, date, text
) to authenticated;

-- ---------- Rekap: soft delete ----------
alter table public.rekap_harian
  add column dihapus_pada timestamptz,
  add column dihapus_oleh uuid references public.profiles (id);

alter table public.rekap_harian drop constraint rekap_harian_karyawan_tanggal_unik;
create unique index rekap_harian_karyawan_tanggal_unik
  on public.rekap_harian (karyawan_id, tanggal) where dihapus_pada is null;

comment on column public.rekap_harian.dihapus_pada is 'Soft delete oleh admin (hapus_rekap, alasan di audit_log). Mutasi stoknya dihapus, item tetap sebagai riwayat.';

drop policy rekap_harian_select on public.rekap_harian;
create policy rekap_harian_select on public.rekap_harian
  for select to authenticated
  using (
    (select public.is_admin())
    or (karyawan_id = (select auth.uid()) and dihapus_pada is null and (select public.is_pengguna_aktif()))
  );

-- Admin tidak menghapus permanen (soft delete lewat hapus_rekap).
drop policy rekap_harian_write_admin on public.rekap_harian;
create policy rekap_harian_insert_admin on public.rekap_harian
  for insert to authenticated with check ((select public.is_admin()));
create policy rekap_harian_update_admin on public.rekap_harian
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy rekap_harian_item_select on public.rekap_harian_item;
create policy rekap_harian_item_select on public.rekap_harian_item
  for select to authenticated
  using (
    (select public.is_admin())
    or exists (
      select 1 from public.rekap_harian r
      where r.id = rekap_id
        and r.karyawan_id = (select auth.uid())
        and r.dihapus_pada is null
        and (select public.is_pengguna_aktif())
    )
  );

drop view public.v_rekap_harian_total;
create view public.v_rekap_harian_total
with (security_invoker = true) as
select
  r.*,
  coalesce(sum(i.qty)           filter (where p.kategori = 'rokok'), 0)::integer as total_qty_rokok,
  coalesce(sum(i.qty * i.harga) filter (where p.kategori = 'rokok'), 0)::bigint  as total_nominal_rokok,
  coalesce(sum(i.qty)           filter (where p.peran_kpi = 'kopi'), 0)::integer as total_qty_kopi,
  coalesce(sum(i.ec)            filter (where p.peran_kpi = 'gdp'),  0)::integer as total_ec_gdp
from public.rekap_harian r
left join public.rekap_harian_item i on i.rekap_id = r.id
left join public.produk p on p.id = i.produk_id
where r.dihapus_pada is null
group by r.id;

-- ---------- Kunci periode ditutup ----------
create or replace function public.label_periode(p_bulan integer, p_tahun integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select (array['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus',
                'September','Oktober','November','Desember'])[p_bulan] || ' ' || p_tahun;
$$;

-- Label periode ditutup yang mencakup tanggal / periode itu; null bila tidak ditutup.
create or replace function public.periode_ditutup_tanggal(p_tanggal date)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select public.label_periode(bulan, tahun) from public.periode_kpi
  where p_tanggal between tgl_mulai and tgl_selesai and status = 'ditutup'
  limit 1;
$$;

create or replace function public.periode_ditutup_id(p_periode_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select public.label_periode(bulan, tahun) from public.periode_kpi
  where id = p_periode_id and status = 'ditutup';
$$;

revoke all on function public.periode_ditutup_tanggal(date) from public, anon, authenticated;
revoke all on function public.periode_ditutup_id(uuid) from public, anon, authenticated;

create or replace function public.tolak_periode_ditutup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_baris jsonb;
  v_label text;
begin
  foreach v_baris in array array[
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end
  ] loop
    continue when v_baris is null;
    if tg_table_name in ('target_kpi', 'realisasi_kpi') then
      v_label := public.periode_ditutup_id((v_baris ->> 'periode_id')::uuid);
    elsif tg_table_name = 'rekap_harian_item' then
      v_label := public.periode_ditutup_tanggal(
        (select r.tanggal from public.rekap_harian r where r.id = (v_baris ->> 'rekap_id')::uuid));
    else
      v_label := public.periode_ditutup_tanggal((v_baris ->> 'tanggal')::date);
    end if;
    if v_label is not null then
      raise exception 'Periode % sudah ditutup; data tidak bisa diubah. Buka kembali periode lewat menu Periode KPI bila perlu koreksi.', v_label
        using errcode = 'P0001';
    end if;
  end loop;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public.tolak_periode_ditutup() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'rekap_harian', 'rekap_harian_item', 'stok_mutasi', 'bon_stok_harian', 'target_kpi', 'realisasi_kpi'
  ] loop
    execute format(
      'create trigger %I before insert or update or delete on public.%I
         for each row execute function public.tolak_periode_ditutup()',
      t || '_kunci_periode', t
    );
  end loop;
end;
$$;

-- ---------- Helper angka ----------
-- Bilangan bulat 0..p_maks dari jsonb; null bila tidak dikirim.
create or replace function public.bilangan_valid(p_nilai jsonb, p_label text, p_maks numeric)
returns bigint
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
    raise exception '% harus angka', p_label using errcode = 'P0001';
  end if;
  v := (p_nilai #>> '{}')::numeric;
  if v < 0 or v <> trunc(v) then
    raise exception '% harus bilangan bulat ≥ 0', p_label using errcode = 'P0001';
  end if;
  if v > p_maks then
    raise exception '% terlalu besar', p_label using errcode = 'P0001';
  end if;
  return v::bigint;
end;
$$;

revoke all on function public.bilangan_valid(jsonb, text, numeric) from public, anon;
grant execute on function public.bilangan_valid(jsonb, text, numeric) to authenticated;

-- Rata-rata per HK aktual, dibulatkan setengah ke atas (keputusan No. 18). HK 0 → 0.
create or replace function public.rata_bulat(p_total numeric, p_hk integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case when coalesce(p_hk, 0) = 0 then 0 else round(coalesce(p_total, 0) / p_hk)::integer end;
$$;

-- ---------- Status KPI ----------
-- KPI penentu: aturan_insentif periode menimpa default per KPI (default Call, Kopi, HK).
-- Tidak ada target / target penentu = 0 → target_tidak_ada; realisasi penentu < target → gugur; selain itu lolos.
create or replace function public.status_kpi_untuk(p_r public.realisasi_kpi)
returns public.status_kpi
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_target public.target_kpi;
  v_kpi    public.kode_kpi;
  v_t      numeric;
  v_r      numeric;
  v_gugur  boolean := false;
begin
  select * into v_target from public.target_kpi
  where periode_id = p_r.periode_id and karyawan_id = p_r.karyawan_id and dihapus_pada is null;
  if not found then
    return 'target_tidak_ada';
  end if;

  for v_kpi in
    select k from unnest(enum_range(null::public.kode_kpi)) k
    where coalesce(
      (select a.is_penentu from public.aturan_insentif a where a.periode_id = p_r.periode_id and a.kpi = k),
      (select a.is_penentu from public.aturan_insentif a where a.periode_id is null and a.kpi = k),
      false)
  loop
    v_t := case v_kpi
      when 'ec_p1' then v_target.ec_p1 when 'ec_p2' then v_target.ec_p2 when 'ec_gdp' then v_target.ec_gdp
      when 'omset' then v_target.omset when 'call' then v_target.call when 'kopi' then v_target.kopi
      when 'hk' then v_target.hk end;
    v_r := case v_kpi
      when 'ec_p1' then p_r.ec_p1 when 'ec_p2' then p_r.ec_p2 when 'ec_gdp' then p_r.ec_gdp
      when 'omset' then p_r.omset when 'call' then p_r.call when 'kopi' then p_r.kopi
      when 'hk' then p_r.hk_aktual end;
    if coalesce(v_t, 0) = 0 then
      return 'target_tidak_ada';
    end if;
    if v_r < v_t then
      v_gugur := true;
    end if;
  end loop;

  return case when v_gugur then 'gugur' else 'lolos' end::public.status_kpi;
end;
$$;

revoke all on function public.status_kpi_untuk(public.realisasi_kpi) from public, anon, authenticated;

-- ---------- Hitung realisasi (internal) ----------
-- Peserta: target aktif ∪ punya rekap di rentang ∪ baris realisasi yang sudah ada.
-- Baris override dilewati. Tanpa target & tanpa rekap → baris non-override dihapus.
create or replace function public._hitung_realisasi(p_periode_id uuid, p_karyawan_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_periode public.periode_kpi;
  v_k       uuid;
  v_r       public.realisasi_kpi;
  v_tot     record;
  v_ada_target boolean;
  v_n       integer := 0;
begin
  select * into v_periode from public.periode_kpi where id = p_periode_id;
  if not found then
    return 0;
  end if;
  if v_periode.status = 'ditutup' then
    raise exception 'Periode % sudah ditutup; realisasi tidak dihitung ulang', public.label_periode(v_periode.bulan, v_periode.tahun)
      using errcode = 'P0001';
  end if;

  for v_k in
    select x.k from (
      select t.karyawan_id as k from public.target_kpi t where t.periode_id = p_periode_id and t.dihapus_pada is null
      union
      select r.karyawan_id from public.rekap_harian r
      where r.tanggal between v_periode.tgl_mulai and v_periode.tgl_selesai and r.dihapus_pada is null
      union
      select z.karyawan_id from public.realisasi_kpi z where z.periode_id = p_periode_id
    ) x
    where p_karyawan_id is null or x.k = p_karyawan_id
    order by 1
  loop
    if exists (select 1 from public.realisasi_kpi z where z.periode_id = p_periode_id and z.karyawan_id = v_k and z.is_override) then
      continue;
    end if;

    -- Total dari rekap: kategori/peran_kpi produk, bukan indeks kolom atau nama (temuan #3).
    with r as (
      select r.id, r.tanggal, r.call, r.ec_p1, r.ec_p2
      from public.rekap_harian r
      where r.karyawan_id = v_k
        and r.tanggal between v_periode.tgl_mulai and v_periode.tgl_selesai
        and r.dihapus_pada is null
    ), it as (
      select
        coalesce(sum(i.ec)  filter (where p.peran_kpi = 'gdp'),   0) as gdp,
        coalesce(sum(i.qty) filter (where p.kategori  = 'rokok'), 0) as omset,
        coalesce(sum(i.qty) filter (where p.peran_kpi = 'kopi'),  0) as kopi
      from public.rekap_harian_item i
      join r on r.id = i.rekap_id
      join public.produk p on p.id = i.produk_id
    )
    select
      (select count(distinct tanggal) from r)::integer as hk,
      (select coalesce(sum(call),  0) from r) as call,
      (select coalesce(sum(ec_p1), 0) from r) as ec_p1,
      (select coalesce(sum(ec_p2), 0) from r) as ec_p2,
      it.gdp, it.omset, it.kopi
    into v_tot
    from it;

    v_ada_target := exists (
      select 1 from public.target_kpi t where t.periode_id = p_periode_id and t.karyawan_id = v_k and t.dihapus_pada is null);

    if not v_ada_target and v_tot.hk = 0 then
      delete from public.realisasi_kpi where periode_id = p_periode_id and karyawan_id = v_k and not is_override;
      continue;
    end if;

    v_r.periode_id  := p_periode_id;
    v_r.karyawan_id := v_k;
    v_r.hk_aktual   := v_tot.hk;
    v_r.ec_p1       := public.rata_bulat(v_tot.ec_p1, v_tot.hk);
    v_r.ec_p2       := public.rata_bulat(v_tot.ec_p2, v_tot.hk);
    v_r.ec_gdp      := public.rata_bulat(v_tot.gdp,   v_tot.hk);
    v_r.omset       := public.rata_bulat(v_tot.omset, v_tot.hk);
    v_r.call        := public.rata_bulat(v_tot.call,  v_tot.hk);
    v_r.kopi        := v_tot.kopi::integer;
    v_r.status_kpi  := public.status_kpi_untuk(v_r);

    insert into public.realisasi_kpi as z (
      periode_id, karyawan_id, ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk_aktual, status_kpi, dihitung_pada, diubah_oleh
    )
    values (
      v_r.periode_id, v_r.karyawan_id, v_r.ec_p1, v_r.ec_p2, v_r.ec_gdp, v_r.omset, v_r.call, v_r.kopi,
      v_r.hk_aktual, v_r.status_kpi, now(), auth.uid()
    )
    on conflict on constraint realisasi_kpi_periode_karyawan_unik do update set
      ec_p1 = excluded.ec_p1, ec_p2 = excluded.ec_p2, ec_gdp = excluded.ec_gdp, omset = excluded.omset,
      call = excluded.call, kopi = excluded.kopi, hk_aktual = excluded.hk_aktual,
      status_kpi = excluded.status_kpi, dihitung_pada = now(), diubah_oleh = auth.uid()
    where not z.is_override;
    v_n := v_n + 1;
  end loop;

  return v_n;
end;
$$;

revoke all on function public._hitung_realisasi(uuid, uuid) from public, anon, authenticated;

-- Publik: admin untuk semua; motoris hanya dirinya (null = dirinya).
create or replace function public.hitung_ulang_realisasi(p_periode_id uuid, p_karyawan_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.is_admin() then
    return public._hitung_realisasi(p_periode_id, p_karyawan_id);
  end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'motoris' and status = 'aktif')
     or (p_karyawan_id is not null and p_karyawan_id <> auth.uid()) then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  return public._hitung_realisasi(p_periode_id, auth.uid());
end;
$$;

revoke all on function public.hitung_ulang_realisasi(uuid, uuid) from public, anon;
grant execute on function public.hitung_ulang_realisasi(uuid, uuid) to authenticated;

-- ---------- Trigger hitung ulang: target & tanggal periode ----------
create or replace function public._target_berubah()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._hitung_realisasi(new.periode_id, new.karyawan_id);
  if tg_op = 'UPDATE' and (old.periode_id, old.karyawan_id) is distinct from (new.periode_id, new.karyawan_id) then
    perform public._hitung_realisasi(old.periode_id, old.karyawan_id);
  end if;
  return null;
end;
$$;

revoke all on function public._target_berubah() from public, anon, authenticated;

create trigger target_kpi_hitung_realisasi
  after insert or update on public.target_kpi
  for each row execute function public._target_berubah();

create or replace function public._periode_tanggal_berubah()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- Rekap bisa pindah periode: hitung ulang semua periode (yang tidak ditutup) di rentang lama ∪ baru.
  for v_id in
    select id from public.periode_kpi
    where status <> 'ditutup'
      and daterange(tgl_mulai, tgl_selesai, '[]')
          && daterange(least(old.tgl_mulai, new.tgl_mulai), greatest(old.tgl_selesai, new.tgl_selesai), '[]')
    order by tgl_mulai
  loop
    perform public._hitung_realisasi(v_id);
  end loop;
  return null;
end;
$$;

revoke all on function public._periode_tanggal_berubah() from public, anon, authenticated;

create trigger periode_kpi_hitung_realisasi
  after update of tgl_mulai, tgl_selesai on public.periode_kpi
  for each row
  when (old.tgl_mulai is distinct from new.tgl_mulai or old.tgl_selesai is distinct from new.tgl_selesai)
  execute function public._periode_tanggal_berubah();

-- ---------- Simpan rekap (internal) ----------
-- p_data: {call, ec_p1, ec_p2, tunai_gonusa, nplus, transfer, biaya, items: [{produk_id, ec, qty}]}
-- Rekap karyawan-tanggal yang sudah ada diganti isinya (item & mutasi terjual/N+ lama dihapus lalu ditulis ulang).
-- Galat per produk membawa DETAIL = produk_id agar UI bisa menandai barisnya.
create or replace function public._simpan_rekap(p_karyawan_id uuid, p_tanggal date, p_data jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_call     integer;
  v_ec_p1    integer;
  v_ec_p2    integer;
  v_tunai    bigint;
  v_nplus    integer;
  v_transfer bigint;
  v_biaya    bigint;
  v_items    jsonb := '[]'::jsonb;
  v_item     record;
  v_produk   record;
  v_ec       integer;
  v_qty      integer;
  v_rekap    public.rekap_harian;
  v_ada      boolean;
  v_nplus_id uuid;
  v_pid      uuid;
  v_nama     text;
  v_sisa     integer;
  v_pakai    integer;
  v_periode  uuid;
begin
  perform public.cek_hari_kerja(p_tanggal);
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'Data rekap tidak valid' using errcode = 'P0001';
  end if;

  v_call     := coalesce(public.bilangan_valid(p_data -> 'call',  'Call',  10000), 0);
  v_ec_p1    := coalesce(public.bilangan_valid(p_data -> 'ec_p1', 'EC P1', 10000), 0);
  v_ec_p2    := coalesce(public.bilangan_valid(p_data -> 'ec_p2', 'EC P2', 10000), 0);
  v_nplus    := coalesce(public.bilangan_valid(p_data -> 'nplus', 'N+',    1000000), 0);
  v_tunai    := coalesce(public.bilangan_valid(p_data -> 'tunai_gonusa', 'Setoran tunai Gonusa', 1000000000), 0);
  v_transfer := coalesce(public.bilangan_valid(p_data -> 'transfer', 'Transfer', 1000000000), 0);
  v_biaya    := coalesce(public.bilangan_valid(p_data -> 'biaya', 'Biaya', 1000000000), 0);
  if v_call < 1 then
    raise exception 'Call minimal 1' using errcode = 'P0001';
  end if;

  if p_data ? 'items' and jsonb_typeof(p_data -> 'items') <> 'array' then
    raise exception 'Daftar produk tidak valid' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(p_data -> 'items', '[]'::jsonb)) e
    group by e ->> 'produk_id' having count(*) > 1
  ) then
    raise exception 'Satu produk muncul lebih dari sekali' using errcode = 'P0001';
  end if;

  for v_item in
    select (e ->> 'produk_id')::uuid as produk_id, e -> 'ec' as ec, e -> 'qty' as qty
    from jsonb_array_elements(coalesce(p_data -> 'items', '[]'::jsonb)) e
  loop
    select id, nama, is_active into v_produk from public.produk where id = v_item.produk_id;
    if not found then
      raise exception 'Produk tidak ditemukan' using errcode = 'P0002';
    end if;
    v_ec  := coalesce(public.bilangan_valid(v_item.ec,  v_produk.nama || ': EC',  10000), 0);
    v_qty := coalesce(public.bilangan_valid(v_item.qty, v_produk.nama || ': QTY', 1000000), 0);
    continue when v_ec = 0 and v_qty = 0;
    if not v_produk.is_active then
      raise exception 'Produk % nonaktif', v_produk.nama using errcode = 'P0001', detail = v_produk.id::text;
    end if;
    if v_ec > v_qty then
      raise exception '%: EC (%) tidak boleh melebihi QTY (%)', v_produk.nama, v_ec, v_qty
        using errcode = 'P0001', detail = v_produk.id::text;
    end if;
    v_items := v_items || jsonb_build_object('produk_id', v_produk.id, 'ec', v_ec, 'qty', v_qty);
  end loop;

  -- Rekap aktif yang sudah ada (edit hari yang sama / koreksi admin).
  select * into v_rekap from public.rekap_harian
  where karyawan_id = p_karyawan_id and tanggal = p_tanggal and dihapus_pada is null
  for update;
  v_ada := found;

  -- Produk N+ disalin ke rekap (keputusan No. 9); edit memakai salinan yang sudah ada.
  v_nplus_id := case when v_ada then v_rekap.nplus_produk_id end;
  if v_nplus_id is null then
    select produk_nplus_id into v_nplus_id from public.setting_umum where id = 1;
  end if;
  if v_nplus > 0 and v_nplus_id is null then
    raise exception 'N+ tidak bisa diisi: produk N+ belum diatur admin' using errcode = 'P0001';
  end if;

  -- Kunci semua produk yang tersentuh (baru, N+, dan mutasi lama) dalam urutan tetap.
  for v_pid in
    select distinct x.pid from (
      select (e ->> 'produk_id')::uuid as pid from jsonb_array_elements(v_items) e
      union select v_nplus_id where v_nplus > 0
      union select m.produk_id from public.stok_mutasi m where v_ada and m.ref_id = v_rekap.id
    ) x
    where x.pid is not null
    order by 1
  loop
    perform public.kunci_stok(p_karyawan_id, v_pid, p_tanggal);
  end loop;

  if v_ada then
    update public.rekap_harian set
      call = v_call, ec_p1 = v_ec_p1, ec_p2 = v_ec_p2, tunai_gonusa = v_tunai, nplus = v_nplus,
      nplus_produk_id = v_nplus_id, transfer = v_transfer, biaya = v_biaya, diubah_oleh = auth.uid()
    where id = v_rekap.id;
    delete from public.rekap_harian_item where rekap_id = v_rekap.id;
    delete from public.stok_mutasi where ref_id = v_rekap.id and jenis in ('terjual', 'nplus');
  else
    insert into public.rekap_harian (
      karyawan_id, tanggal, call, ec_p1, ec_p2, tunai_gonusa, nplus, nplus_produk_id, transfer, biaya
    )
    values (p_karyawan_id, p_tanggal, v_call, v_ec_p1, v_ec_p2, v_tunai, v_nplus, v_nplus_id, v_transfer, v_biaya)
    returning * into v_rekap;
  end if;

  -- Item: harga snapshot diisi trigger rekap_item_isi_harga dari riwayat harga tanggal rekap.
  insert into public.rekap_harian_item (rekap_id, produk_id, ec, qty, harga)
  select v_rekap.id, (e ->> 'produk_id')::uuid, (e ->> 'ec')::integer, (e ->> 'qty')::integer, null
  from jsonb_array_elements(v_items) e;

  insert into public.stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty, ref_id)
  select p_karyawan_id, (e ->> 'produk_id')::uuid, p_tanggal, 'terjual', -(e ->> 'qty')::integer, v_rekap.id
  from jsonb_array_elements(v_items) e;

  if v_nplus > 0 then
    insert into public.stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty, ref_id)
    values (p_karyawan_id, v_nplus_id, p_tanggal, 'nplus', -v_nplus, v_rekap.id);
  end if;

  -- Cek stok tiap produk yang dipakai rekap ini (keputusan No. 10, 14, 20).
  for v_pid in
    select (e ->> 'produk_id')::uuid from jsonb_array_elements(v_items) e
    union select v_nplus_id where v_nplus > 0
  loop
    select nama into v_nama from public.produk where id = v_pid;
    if not exists (
      select 1 from public.stok_mutasi m
      where m.karyawan_id = p_karyawan_id and m.produk_id = v_pid and m.tanggal = p_tanggal
        and m.jenis in ('bon_awal', 'penambahan')
    ) then
      raise exception 'Belum ada bon untuk %, hubungi admin', v_nama using errcode = 'P0001', detail = v_pid::text;
    end if;
    select v.sisa into v_sisa from public.v_stok_harian v
    where v.karyawan_id = p_karyawan_id and v.produk_id = v_pid and v.tanggal = p_tanggal;
    if v_sisa < 0 then
      v_pakai := coalesce((select (e ->> 'qty')::integer from jsonb_array_elements(v_items) e
                           where (e ->> 'produk_id')::uuid = v_pid), 0)
               + case when v_pid = v_nplus_id then v_nplus else 0 end;
      raise exception '%: % melebihi stok (tersedia %)',
        v_nama,
        case when v_pid = v_nplus_id and v_nplus > 0 then format('QTY + N+ (%s)', v_pakai) else format('QTY (%s)', v_pakai) end,
        v_sisa + v_pakai
        using errcode = 'P0001', detail = v_pid::text;
    end if;
  end loop;

  v_periode := public.periode_untuk_tanggal(p_tanggal);
  if v_periode is not null then
    perform public._hitung_realisasi(v_periode, p_karyawan_id);
  end if;

  return v_rekap.id;
end;
$$;

revoke all on function public._simpan_rekap(uuid, date, jsonb) from public, anon, authenticated;

-- ---------- Wrapper motoris: hanya dirinya, hanya hari ini (keputusan No. 15) ----------
create or replace function public.simpan_rekap_harian(p_data jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'motoris' and status = 'aktif') then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  return public._simpan_rekap(auth.uid(), public.hari_ini_jakarta(), p_data);
end;
$$;

revoke all on function public.simpan_rekap_harian(jsonb) from public, anon;
grant execute on function public.simpan_rekap_harian(jsonb) to authenticated;

-- ---------- Wrapper admin ----------
create or replace function public.alasan_wajib(p_alasan text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  if length(trim(coalesce(p_alasan, ''))) < 3 then
    raise exception 'Alasan wajib diisi (minimal 3 karakter)' using errcode = '22023';
  end if;
  return trim(p_alasan);
end;
$$;

revoke all on function public.alasan_wajib(text) from public, anon;
grant execute on function public.alasan_wajib(text) to authenticated;

-- Koreksi rekap atau tambah rekap terlewat (tanggal lampau boleh, masa depan tidak).
create or replace function public.koreksi_rekap(p_karyawan_id uuid, p_tanggal date, p_data jsonb, p_alasan text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform set_config('app.alasan', public.alasan_wajib(p_alasan), true);
  if not exists (select 1 from public.profiles where id = p_karyawan_id and role = 'motoris') then
    raise exception 'Karyawan tidak ditemukan' using errcode = 'P0002';
  end if;
  if p_tanggal > public.hari_ini_jakarta() then
    raise exception 'Rekap untuk tanggal yang akan datang tidak bisa dibuat' using errcode = 'P0001';
  end if;
  return public._simpan_rekap(p_karyawan_id, p_tanggal, p_data);
end;
$$;

revoke all on function public.koreksi_rekap(uuid, date, jsonb, text) from public, anon;
grant execute on function public.koreksi_rekap(uuid, date, jsonb, text) to authenticated;

-- Soft delete rekap; mutasi terjual/N+ dihapus agar stok kembali; realisasi dihitung ulang.
create or replace function public.hapus_rekap(p_id uuid, p_alasan text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rekap   public.rekap_harian;
  v_pid     uuid;
  v_periode uuid;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform set_config('app.alasan', public.alasan_wajib(p_alasan), true);

  select * into v_rekap from public.rekap_harian where id = p_id and dihapus_pada is null for update;
  if not found then
    raise exception 'Rekap tidak ditemukan (mungkin sudah dihapus)' using errcode = 'P0002';
  end if;

  for v_pid in select distinct produk_id from public.stok_mutasi where ref_id = p_id order by 1 loop
    perform public.kunci_stok(v_rekap.karyawan_id, v_pid, v_rekap.tanggal);
  end loop;
  delete from public.stok_mutasi where ref_id = p_id and jenis in ('terjual', 'nplus');
  update public.rekap_harian set dihapus_pada = now(), dihapus_oleh = auth.uid(), diubah_oleh = auth.uid() where id = p_id;

  v_periode := public.periode_untuk_tanggal(v_rekap.tanggal);
  if v_periode is not null then
    perform public._hitung_realisasi(v_periode, v_rekap.karyawan_id);
  end if;
end;
$$;

revoke all on function public.hapus_rekap(uuid, text) from public, anon;
grant execute on function public.hapus_rekap(uuid, text) to authenticated;

-- ---------- Override realisasi ----------
-- p_nilai: {ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk_aktual} bilangan bulat ≥ 0.
-- Status dihitung dari nilai override dengan aturan yang sama.
create or replace function public.override_realisasi(p_periode_id uuid, p_karyawan_id uuid, p_nilai jsonb, p_alasan text)
returns public.status_kpi
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r      public.realisasi_kpi;
  v_alasan text;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  v_alasan := public.alasan_wajib(p_alasan);
  perform set_config('app.alasan', v_alasan, true);
  perform 1 from public.periode_kpi where id = p_periode_id;
  if not found then
    raise exception 'Periode tidak ditemukan' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.profiles where id = p_karyawan_id and role = 'motoris') then
    raise exception 'Karyawan tidak ditemukan' using errcode = 'P0002';
  end if;
  if p_nilai is null or jsonb_typeof(p_nilai) <> 'object' then
    raise exception 'Nilai override tidak valid' using errcode = 'P0001';
  end if;

  v_r.periode_id  := p_periode_id;
  v_r.karyawan_id := p_karyawan_id;
  v_r.ec_p1     := coalesce(public.bilangan_valid(p_nilai -> 'ec_p1',     'EC P1',     10000), 0);
  v_r.ec_p2     := coalesce(public.bilangan_valid(p_nilai -> 'ec_p2',     'EC P2',     10000), 0);
  v_r.ec_gdp    := coalesce(public.bilangan_valid(p_nilai -> 'ec_gdp',    'EC GDP',    10000), 0);
  v_r.omset     := coalesce(public.bilangan_valid(p_nilai -> 'omset',     'Omset',     1000000), 0);
  v_r.call      := coalesce(public.bilangan_valid(p_nilai -> 'call',      'Call',      10000), 0);
  v_r.kopi      := coalesce(public.bilangan_valid(p_nilai -> 'kopi',      'Kopi',      1000000), 0);
  v_r.hk_aktual := coalesce(public.bilangan_valid(p_nilai -> 'hk_aktual', 'HK aktual', 100), 0);
  v_r.status_kpi := public.status_kpi_untuk(v_r);

  insert into public.realisasi_kpi as z (
    periode_id, karyawan_id, ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk_aktual, status_kpi,
    is_override, alasan, diubah_oleh
  )
  values (
    v_r.periode_id, v_r.karyawan_id, v_r.ec_p1, v_r.ec_p2, v_r.ec_gdp, v_r.omset, v_r.call, v_r.kopi,
    v_r.hk_aktual, v_r.status_kpi, true, v_alasan, auth.uid()
  )
  on conflict on constraint realisasi_kpi_periode_karyawan_unik do update set
    ec_p1 = excluded.ec_p1, ec_p2 = excluded.ec_p2, ec_gdp = excluded.ec_gdp, omset = excluded.omset,
    call = excluded.call, kopi = excluded.kopi, hk_aktual = excluded.hk_aktual, status_kpi = excluded.status_kpi,
    is_override = true, alasan = excluded.alasan, diubah_oleh = auth.uid();

  return v_r.status_kpi;
end;
$$;

revoke all on function public.override_realisasi(uuid, uuid, jsonb, text) from public, anon;
grant execute on function public.override_realisasi(uuid, uuid, jsonb, text) to authenticated;

create or replace function public.batalkan_override(p_periode_id uuid, p_karyawan_id uuid, p_alasan text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform set_config('app.alasan', public.alasan_wajib(p_alasan), true);

  update public.realisasi_kpi set is_override = false, alasan = null, diubah_oleh = auth.uid()
  where periode_id = p_periode_id and karyawan_id = p_karyawan_id and is_override;
  if not found then
    raise exception 'Tidak ada override untuk karyawan ini' using errcode = 'P0002';
  end if;
  perform public._hitung_realisasi(p_periode_id, p_karyawan_id);
end;
$$;

revoke all on function public.batalkan_override(uuid, uuid, text) from public, anon;
grant execute on function public.batalkan_override(uuid, uuid, text) to authenticated;
