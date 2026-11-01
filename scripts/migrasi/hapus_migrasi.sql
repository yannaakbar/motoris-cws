-- Hapus hasil migrasi data v1.3 (baris yang tercatat di public.migrasi_baris).
-- Jalankan dari koneksi DB langsung (psql / SQL Editor), BUKAN lewat aplikasi:
--   psql "$SUPABASE_DB_URL" -f scripts/migrasi/hapus_migrasi.sql
-- Juga dipakai `npm run migrasi -- --tulis --timpa` (tanpa baris begin/commit, di transaksi yang sama).
-- Akun Supabase Auth TIDAK dihapus (dipakai ulang saat migrasi dijalankan lagi); hapus manual di Dashboard bila perlu.
-- Gagal (mis. slip/insentif/rekap baru sistem merujuk data migrasi) = seluruh transaksi dibatalkan.
begin;

select set_config('app.migrasi', 'hapus', true);
select set_config('app.alasan', 'Hapus hasil migrasi data v1.3', true);

-- Periode ditutup mengunci rekap/target/realisasi: buka dulu.
update public.periode_kpi set status = 'nonaktif'
where id in (select baris_id from public.migrasi_baris where tabel = 'periode_kpi') and status <> 'nonaktif';

-- Putus rujukan insentif → slip sebelum slip dihapus.
update public.insentif set dibayar_lewat_slip_id = null
where dibayar_lewat_slip_id in (select baris_id from public.migrasi_baris where tabel = 'slip_gaji');

delete from public.slip_gaji     where id in (select baris_id from public.migrasi_baris where tabel = 'slip_gaji');
delete from public.insentif      where id in (select baris_id from public.migrasi_baris where tabel = 'insentif');
delete from public.realisasi_kpi where periode_id in (select baris_id from public.migrasi_baris where tabel = 'periode_kpi');
delete from public.rekap_harian  where id in (select baris_id from public.migrasi_baris where tabel = 'rekap_harian');
delete from public.target_kpi    where periode_id in (select baris_id from public.migrasi_baris where tabel = 'periode_kpi');
delete from public.periode_gaji  where id in (select baris_id from public.migrasi_baris where tabel = 'periode_gaji');
delete from public.periode_kpi   where id in (select baris_id from public.migrasi_baris where tabel = 'periode_kpi');
delete from public.produk_harga  where id in (select baris_id from public.migrasi_baris where tabel = 'produk_harga');
delete from public.profiles      where id in (select baris_id from public.migrasi_baris where tabel = 'profiles') and role = 'motoris';
delete from public.migrasi_baris;

commit;
