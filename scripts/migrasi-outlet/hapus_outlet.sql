-- Hapus outlet hasil impor sheet "Maping Outlet" (dibuat_oleh kosong = hasil impor, keputusan No. 36).
-- Jalankan dari koneksi DB langsung (psql / SQL Editor), BUKAN lewat aplikasi:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f scripts/migrasi-outlet/hapus_outlet.sql
-- Outlet yang ditambah admin (dibuat_oleh terisi) tidak disentuh.
-- DITOLAK tanpa menghapus apa pun bila ada outlet hasil impor yang sudah disentuh setelah impor:
-- diubah admin (diubah_oleh terisi), punya foto (foto_path terisi), atau dirujuk cek_outlet_item.
-- Pesan galat menyebut jumlah dan 5 contoh. Aturan sama dengan `npm run migrasi-outlet -- --tulis --timpa`.
begin;

lock table public.outlet in share row exclusive mode;

do $$
declare
  v_jumlah bigint;
  v_contoh text;
begin
  with t as (
    select o.kode_outlet as kode, o.nama_outlet as nama,
           concat_ws(', ',
             case when o.diubah_oleh is not null then 'diubah admin' end,
             case when o.foto_path is not null then 'punya foto' end,
             case when exists (select 1 from public.cek_outlet_item i where i.outlet_id = o.id) then 'dipakai cek outlet' end) as sebab
    from public.outlet o
    where o.dibuat_oleh is null
  ), h as (
    select * from t where sebab <> ''
  )
  select (select count(*) from h),
         (select string_agg(format('%s %s (%s)', coalesce(kode, '(tanpa kode)'), nama, sebab), '; ' order by kode nulls last, nama)
          from (select * from h order by kode nulls last, nama limit 5) c)
  into v_jumlah, v_contoh;

  if v_jumlah > 0 then
    raise exception 'Ditolak, tidak ada yang dihapus: % outlet hasil impor sudah disentuh setelah impor. Contoh: %', v_jumlah, v_contoh;
  end if;
end;
$$;

select set_config('app.migrasi', 'hapus', true);

delete from public.outlet where dibuat_oleh is null;

commit;
