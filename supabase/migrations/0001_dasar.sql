-- =============================================================
-- 0001_dasar.sql
-- Extension, tipe enum, dan helper umum.
-- =============================================================

-- pg_trgm: pencarian nama/kode outlet (±13.800 baris) dengan ILIKE.
create extension if not exists pg_trgm with schema extensions;

-- ---------- Tipe enum ----------
create type public.peran_pengguna    as enum ('admin', 'motoris');
create type public.status_aktif      as enum ('aktif', 'nonaktif');
create type public.kategori_produk   as enum ('rokok', 'gonusa');
create type public.peran_kpi_produk  as enum ('gdp', 'kopi');
create type public.satuan_produk     as enum ('bks', 'renteng');
create type public.status_periode    as enum ('aktif', 'nonaktif', 'ditutup');
create type public.kode_kpi          as enum ('ec_p1', 'ec_p2', 'ec_gdp', 'omset', 'call', 'kopi', 'hk');
create type public.status_kpi        as enum ('lolos', 'gugur', 'target_tidak_ada');
create type public.jenis_mutasi_stok as enum ('bon_awal', 'penambahan', 'terjual', 'nplus', 'koreksi');
create type public.status_bayar      as enum ('belum', 'sudah');
create type public.status_slip       as enum ('draft', 'final', 'dibayar');
create type public.status_cek_outlet as enum ('rencana', 'berjalan', 'selesai');
create type public.status_item_cek   as enum ('belum', 'sudah_dicek', 'tutup', 'tidak_ditemukan');

-- ---------- Helper ----------

-- Mengisi kolom diubah_pada otomatis.
create or replace function public.set_diubah_pada()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.diubah_pada := now();
  return new;
end;
$$;

-- Tanggal hari ini menurut zona Asia/Jakarta (batas hari rekap & periode).
create or replace function public.hari_ini_jakarta()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Jakarta')::date;
$$;

-- Jumlah hari Senin–Jumat dalam rentang inklusif (sama dengan hitungHariKerja v1.3).
create or replace function public.hitung_hari_kerja(p_mulai date, p_selesai date)
returns integer
language sql
immutable
set search_path = ''
as $$
  select count(*)::integer
  from generate_series(p_mulai, p_selesai, interval '1 day') as d
  where extract(isodow from d) < 6;
$$;
