-- Hapus outlet hasil impor sheet "Maping Outlet" (dibuat_oleh kosong = hasil impor, keputusan No. 36).
-- Jalankan dari koneksi DB langsung (psql / SQL Editor), BUKAN lewat aplikasi:
--   psql "$SUPABASE_DB_URL" -f scripts/migrasi-outlet/hapus_outlet.sql
-- Outlet yang ditambah admin (dibuat_oleh terisi) tidak disentuh.
-- Gagal (mis. outlet sudah dipakai di cek outlet) = seluruh transaksi dibatalkan.
-- Foto yang sudah diunggah ke R2 untuk outlet ini TIDAK ikut terhapus; hapus manual di bucket (prefix outlet/<id>/).
begin;

select set_config('app.migrasi', 'hapus', true);

delete from public.outlet where dibuat_oleh is null;

commit;
