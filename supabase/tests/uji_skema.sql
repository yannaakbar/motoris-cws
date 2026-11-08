-- Uji skema & RLS. Jalankan HANYA di database lokal (supabase start / psql), JANGAN di produksi: membuat data uji.
-- psql "$DB_URL_LOKAL" -f supabase/tests/uji_skema.sql
\set ON_ERROR_STOP 1
\set QUIET 1
create or replace function pg_temp.cek(kondisi boolean, nama text) returns void language plpgsql as $$
begin
  if not kondisi then raise exception 'GAGAL: %', nama; end if;
  raise notice 'OK  %', nama;
end $$;

-- 1. RLS aktif di semua tabel public
select pg_temp.cek(
  not exists (select 1 from pg_tables where schemaname='public' and not rowsecurity),
  'RLS aktif di semua tabel public');

-- 2. Helper hitung
select pg_temp.cek(public.hitung_hari_kerja('2026-03-01','2026-04-04') = 25, 'HK 1 Mar–4 Apr 2026 = 25');
select pg_temp.cek(public.hitung_hari_kerja('2026-10-24','2026-10-25') = 0,  'HK Sabtu–Minggu = 0');
select pg_temp.cek(public.hitung_hari_kerja('2026-10-26','2026-10-30') = 5,  'HK Senin–Jumat = 5');
select pg_temp.cek((select count(*) from produk) = 30, 'Seed 30 produk');
select pg_temp.cek((select count(*) from produk where is_flat) = 13, 'Seed 13 produk flat');
select pg_temp.cek((select sum(nominal) from aturan_insentif where periode_id is null) = 500000, 'Insentif maksimal 500.000');

-- 3. Akun
insert into auth.users (id, email, raw_app_meta_data) values
 ('00000000-0000-0000-0000-0000000000a1','admin@cws.test','{"role":"admin","nama":"Admin CWS"}'),
 ('00000000-0000-0000-0000-0000000000b1','budi@cws.test','{"role":"motoris","nama":"Budi","id_karyawan":"KRY001"}'),
 ('00000000-0000-0000-0000-0000000000b2','cici@cws.test','{"role":"motoris","nama":"Cici","id_karyawan":"KRY002"}');
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000c1','penyusup@x.test','{"role":"admin"}');
select pg_temp.cek((select count(*) from profiles) = 3, 'Profil dibuat dari app_metadata saja (user_metadata diabaikan)');
update profiles set bank = 'BCA' where id_karyawan = 'KRY001';

-- 3a. Karyawan (0013): email unik tanpa beda huruf, bank hanya nilai tetap huruf besar
do $$ begin
  update public.profiles set email = 'BUDI@cws.test' where id_karyawan = 'KRY002';
  raise exception 'GAGAL: email dobel diterima';
exception when unique_violation then raise notice 'OK  Email dobel (beda huruf) ditolak';
end $$;
do $$ begin
  update public.profiles set bank = 'bca' where id_karyawan = 'KRY002';
  raise exception 'GAGAL: bank huruf kecil diterima';
exception when check_violation then raise notice 'OK  Bank huruf kecil ditolak';
end $$;
do $$ begin
  update public.profiles set bank = 'BANK X' where id_karyawan = 'KRY002';
  raise exception 'GAGAL: bank di luar daftar diterima';
exception when check_violation then raise notice 'OK  Bank di luar daftar ditolak';
end $$;
update profiles set bank = 'MANDIRI' where id_karyawan = 'KRY002';
select pg_temp.cek((select bank from profiles where id_karyawan = 'KRY002') = 'MANDIRI', 'Bank MANDIRI diterima');
update profiles set bank = null where id_karyawan = 'KRY002';

-- 4. Data uji sebagai admin
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';

insert into periode_kpi (id, bulan, tahun, tgl_mulai, tgl_selesai, status)
values ('11111111-0000-0000-0000-000000000001', 10, 2026, '2026-10-01', '2026-10-31', 'aktif');
select pg_temp.cek((select hk_target from periode_kpi) = 22, 'hk_target Okt 2026 otomatis = 22');

insert into target_kpi (periode_id, karyawan_id, ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk) values
 ('11111111-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1', 20,10,5,60,40,30,22),
 ('11111111-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b2', 20,10,5,60,40,30,22);

insert into rekap_harian (id, karyawan_id, tanggal, call, ec_p1, ec_p2, tunai_gonusa, transfer, biaya)
values ('22222222-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1','2026-10-26', 45, 22, 11, 42600, 100000, 15000),
       ('22222222-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000b2','2026-10-26', 30, 10, 5, 0, 0, 0);
insert into rekap_harian_item (rekap_id, produk_id, ec, qty)
select '22222222-0000-0000-0000-000000000001', id, x.ec, x.qty
from (values ('DSP',4,10),('DCK',3,5),('KOP',2,3)) x(kode,ec,qty) join produk p on p.kode = x.kode;

insert into stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty, ref_id)
select '00000000-0000-0000-0000-0000000000b1', p.id, '2026-10-26', x.jenis::jenis_mutasi_stok, x.qty, null
from (values ('DSP','bon_awal',10),('DSP','penambahan',5),('DSP','terjual',-10)) x(kode,jenis,qty) join produk p on p.kode = x.kode;

-- Sejak 0017 insert target memicu hitung ulang, jadi baris realisasi sudah ada → upsert.
insert into realisasi_kpi (periode_id, karyawan_id, ec_p1, call, kopi, hk_aktual, status_kpi) values
 ('11111111-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1', 22, 45, 3, 1, 'gugur')
on conflict (periode_id, karyawan_id) do update set
  ec_p1 = excluded.ec_p1, call = excluded.call, kopi = excluded.kopi, hk_aktual = excluded.hk_aktual, status_kpi = excluded.status_kpi;

insert into insentif (id, periode_id, karyawan_id, status_kpi, insentif_ec_p1, total) values
 ('33333333-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1','lolos',150000,150000);

insert into slip_gaji (id, karyawan_id, bulan, tahun, parameter_gaji_id, hk_target, hk_aktual,
  gaji_pokok, uang_bensin, uang_makan, tunjangan_tetap, insentif, total_penerimaan,
  bpjs_tk, bpjs_kes, jaminan, biaya_transfer, total_potongan, diterima, status, dibayar_pada, pdf_path)
values
 ('44444444-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1', 9, 2026,
  public.parameter_gaji_untuk_bulan(9, 2026), 22, 20, 1650000, 500000, 450000, 350000, 0, 2950000,
  71081, 23694, 100000, 0, 194775, 2755225, 'dibayar', '2026-09-30',
  '00000000-0000-0000-0000-0000000000b1/44444444-0000-0000-0000-000000000001.pdf'),
 ('44444444-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000b1', 10, 2026,
  public.parameter_gaji_untuk_bulan(10, 2026), 22, 0, 0,0,0,0,0,0, 0,0,0,0,0,0, 'draft', null,
  '00000000-0000-0000-0000-0000000000b1/44444444-0000-0000-0000-000000000002.pdf');

insert into storage.objects (bucket_id, name) values
 ('slip-gaji','00000000-0000-0000-0000-0000000000b1/44444444-0000-0000-0000-000000000001.pdf'),
 ('slip-gaji','00000000-0000-0000-0000-0000000000b1/44444444-0000-0000-0000-000000000002.pdf');

-- Koreksi target oleh admin dengan alasan → audit
select set_config('app.alasan', 'Revisi target dari SPV', true);
update target_kpi set call = 42 where karyawan_id = '00000000-0000-0000-0000-0000000000b1';
-- Hitung ulang realisasi otomatis (bukan override) → tidak diaudit
update realisasi_kpi set call = 46;
select pg_temp.cek((select count(*) from audit_log where tabel='target_kpi' and aksi='UPDATE' and alasan='Revisi target dari SPV') = 1, 'Audit koreksi target + alasan');
select pg_temp.cek((select count(*) from audit_log where tabel='realisasi_kpi') = 0, 'Realisasi otomatis tidak diaudit');
select pg_temp.cek((select count(*) from audit_log where tabel='rekap_harian') = 2, 'Rekap yang ditulis admin diaudit');
commit;

-- 5. Nilai turunan
select pg_temp.cek((select total_nominal_rokok from v_rekap_harian_total where id='22222222-0000-0000-0000-000000000001') = 311000, 'Nominal rokok 10×22.900 + 5×16.400 = 311.000');
select pg_temp.cek((select total_qty_rokok from v_rekap_harian_total where id='22222222-0000-0000-0000-000000000001') = 15, 'QTY rokok = 15 (Kopi tidak ikut)');
select pg_temp.cek((select total_qty_kopi from v_rekap_harian_total where id='22222222-0000-0000-0000-000000000001') = 3, 'QTY Kopi = 3');
select pg_temp.cek((select total_ec_gdp from v_rekap_harian_total where id='22222222-0000-0000-0000-000000000001') = 4, 'EC GDP = EC D SUPER = 4');
select pg_temp.cek((select (bon_awal, penambahan, terjual, sisa) = (10,5,10,5) from v_stok_harian v join produk p on p.id=v.produk_id where p.kode='DSP'), 'Stok DSP: bon 10 + tambah 5 − terjual 10 = 5');
select pg_temp.cek(public.harga_produk_pada((select id from produk where kode='DSP'), '2024-12-31') is null, 'Harga sebelum berlaku = null');
insert into produk_harga (produk_id, harga, berlaku_mulai) select id, 23500, '2026-11-01' from produk where kode='DSP';
select pg_temp.cek(public.harga_produk_pada((select id from produk where kode='DSP'), '2026-10-31') = 22900
               and public.harga_produk_pada((select id from produk where kode='DSP'), '2026-11-01') = 23500, 'Riwayat harga per tanggal');

-- 6. RLS motoris Budi
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.cek((select count(*) from profiles) = 1, 'Motoris: hanya profil sendiri');
select pg_temp.cek((select count(*) from target_kpi) = 1, 'Motoris: hanya target sendiri');
select pg_temp.cek((select count(*) from rekap_harian) = 1, 'Motoris: hanya rekap sendiri');
select pg_temp.cek((select count(*) from rekap_harian_item) = 3, 'Motoris: item rekap sendiri');
select pg_temp.cek((select count(*) from stok_mutasi) = 3, 'Motoris: stok sendiri');
select pg_temp.cek((select count(*) from insentif) = 1, 'Motoris: insentif sendiri');
select pg_temp.cek((select count(*) from slip_gaji) = 1, 'Motoris: slip draft tersembunyi, yang dibayar tampil');
select pg_temp.cek((select count(*) from storage.objects) = 1, 'Motoris: PDF slip draft tidak bisa diakses');
select pg_temp.cek((select count(*) from produk) = 30, 'Motoris: boleh baca produk');
select pg_temp.cek((select count(*) from audit_log) = 0, 'Motoris: audit tertutup');
select pg_temp.cek((select count(*) from parameter_gaji) = 0, 'Motoris: parameter gaji tertutup');
select pg_temp.cek((select count(*) from aturan_insentif) = 0, 'Motoris: aturan insentif tertutup');
select pg_temp.cek((select count(*) from outlet) = 0, 'Motoris: outlet tertutup');
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.cek((select role from profiles) = 'motoris', 'Motoris tidak bisa menaikkan role');
update slip_gaji set diterima = 99999999;
select pg_temp.cek((select diterima from slip_gaji) = 2755225, 'Motoris tidak bisa ubah slip');
commit;

do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
  insert into rekap_harian (karyawan_id, tanggal) values ('00000000-0000-0000-0000-0000000000b1','2026-10-27');
  raise exception 'GAGAL: motoris bisa insert rekap langsung';
exception when insufficient_privilege then raise notice 'OK  Motoris tidak bisa insert rekap langsung (harus lewat fungsi server)';
end $$;

-- 7. Constraint
do $$ begin
  insert into periode_kpi (bulan, tahun, tgl_mulai, tgl_selesai, status) values (11, 2026, '2026-11-01', '2026-11-30', 'aktif');
  raise exception 'GAGAL: dua periode aktif';
exception when unique_violation then raise notice 'OK  Hanya satu periode aktif';
end $$;
do $$ begin
  insert into periode_kpi (bulan, tahun, tgl_mulai, tgl_selesai, status) values (11, 2026, '2026-10-30', '2026-11-30', 'nonaktif');
  raise exception 'GAGAL: periode bertumpuk';
exception when exclusion_violation then raise notice 'OK  Periode tidak boleh bertumpuk';
end $$;
do $$ begin
  update insentif set total = 1;
  raise exception 'GAGAL: total insentif tidak konsisten';
exception when check_violation then raise notice 'OK  Total insentif harus = jumlah komponen';
end $$;
do $$ begin
  update realisasi_kpi set is_override = true;
  raise exception 'GAGAL: override tanpa alasan';
exception when check_violation then raise notice 'OK  Override realisasi wajib alasan';
end $$;
do $$ begin
  insert into parameter_gaji (berlaku_mulai, gaji_pokok_harian, uang_bensin_harian, uang_makan_harian, tunjangan_tetap, dasar_upah_bpjs, persen_bpjs_tk, persen_bpjs_kes, jaminan, biaya_transfer_non_bca)
  values ('2026-11-15', 1,1,1,1,1,1,1,1,1);
  raise exception 'GAGAL: parameter gaji tengah bulan';
exception when check_violation then raise notice 'OK  Parameter gaji berlaku per awal bulan';
end $$;
do $$ begin
  insert into stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty)
  select '00000000-0000-0000-0000-0000000000b1', id, '2026-10-26', 'bon_awal', 3 from produk where kode='DSP';
  raise exception 'GAGAL: bon awal ganda';
exception when unique_violation then raise notice 'OK  Bon awal satu baris per karyawan/produk/hari';
end $$;

-- 8. Motoris nonaktif kehilangan akses
update profiles set status = 'nonaktif' where id_karyawan = 'KRY001';
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.cek((select count(*) from rekap_harian) + (select count(*) from slip_gaji) + (select count(*) from produk) = 0, 'Motoris nonaktif tidak melihat data');
commit;

-- 9. Anon tidak melihat apa pun
begin;
set local role anon;
select pg_temp.cek((select count(*) from produk) + (select count(*) from profiles) = 0, 'Anon tidak melihat data');
commit;

select pg_temp.cek((select array_agg(tablename::text order by tablename) from pg_publication_tables where pubname='supabase_realtime')
                   = array['insentif', 'profiles', 'realisasi_kpi', 'rekap_harian', 'slip_gaji', 'target_kpi'],
  'Realtime: realisasi_kpi & rekap_harian (0009) + insentif, slip_gaji, target_kpi, profiles (0032)');
-- 10. Produk Gonusa (0011)
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into produk (nama, kategori, sub_kategori, satuan) values ('TEH BOTOL UJI', 'gonusa', 'Minuman', 'botol');
insert into produk_harga (produk_id, harga, berlaku_mulai) select id, 5000, '2026-10-01' from produk where nama = 'TEH BOTOL UJI';
select pg_temp.cek((select kode from produk where nama = 'TEH BOTOL UJI') = 'GNS001', 'Kode Gonusa otomatis GNS001');
select pg_temp.cek((select satuan from produk where nama = 'TEH BOTOL UJI') = 'botol', 'Satuan bebas (botol)');
select pg_temp.cek(public.hapus_produk((select id from produk where nama = 'TEH BOTOL UJI')) = 'dihapus', 'Produk belum dipakai → dihapus permanen');
select pg_temp.cek((select count(*) from produk where nama = 'TEH BOTOL UJI') = 0, 'Produk & harganya hilang');
select pg_temp.cek(public.hapus_produk((select id from produk where kode = 'KOP')) = 'dinonaktifkan', 'Produk sudah dipakai rekap → dinonaktifkan');
select pg_temp.cek((select not is_active from produk where kode = 'KOP') and (select count(*) from rekap_harian_item i join produk p on p.id = i.produk_id where p.kode = 'KOP') = 1, 'Rekap lama dengan KOP tetap utuh');
select pg_temp.cek((select count(*) from audit_log where tabel = 'produk' and aksi = 'DELETE') = 1, 'Hapus produk tercatat di audit');
commit;

update profiles set status = 'aktif' where id_karyawan = 'KRY001';
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
  perform public.hapus_produk((select id from public.produk where kode = 'DSP'));
  raise exception 'GAGAL: motoris bisa hapus produk';
exception when insufficient_privilege then raise notice 'OK  Motoris tidak bisa hapus produk';
end $$;

-- 11. Login & sesi (0012)
-- Lockout: dipanggil anon dari form login
begin;
set local role anon;
select pg_temp.cek((public.catat_login_gagal('Admin@CWS.test') ->> 'sisa_percobaan')::int = 4, 'Gagal ke-1 → sisa 4 (email tidak peka huruf besar)');
select public.catat_login_gagal('admin@cws.test'), public.catat_login_gagal('admin@cws.test'), public.catat_login_gagal('admin@cws.test');
select pg_temp.cek((public.cek_lockout('admin@cws.test')) = 0, 'Setelah 4 gagal belum terkunci');
select pg_temp.cek((public.catat_login_gagal('admin@cws.test') ->> 'terkunci')::boolean, 'Gagal ke-5 → terkunci');
select pg_temp.cek(public.cek_lockout('admin@cws.test') between 295 and 300, 'Terkunci ±5 menit');
select pg_temp.cek((public.catat_login_gagal('admin@cws.test') ->> 'sisa_percobaan')::int = 0, 'Percobaan saat terkunci tidak dihitung ulang');
commit;

-- Login via API saat terkunci tetap ditolak di daftarkan_sesi
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","session_id":"aaaaaaaa-0000-0000-0000-000000000001","email":"admin@cws.test"}', true);
  perform public.daftarkan_sesi('uji', '10.0.0.1');
  raise exception 'GAGAL: daftarkan_sesi saat terkunci';
exception when insufficient_privilege then raise notice 'OK  daftarkan_sesi ditolak saat akun terkunci';
end $$;

-- Kunci habis → hitungan mulai dari awal
update public.login_kunci set terkunci_sampai = now() - interval '1 second' where email = 'admin@cws.test';
select pg_temp.cek(public.cek_lockout('admin@cws.test') = 0, 'Kunci habis → boleh login');
select pg_temp.cek((public.catat_login_gagal('admin@cws.test') ->> 'sisa_percobaan')::int = 4, 'Setelah kunci habis hitungan mulai dari awal');

-- Admin login di perangkat 1
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","session_id":"aaaaaaaa-0000-0000-0000-000000000001","email":"admin@cws.test"}', true);
select pg_temp.cek(public.daftarkan_sesi('Chrome HP', '10.0.0.1') between now() + interval '7 hours 59 minutes' and now() + interval '8 hours', 'Sesi berlaku 8 jam');
select pg_temp.cek((select valid and alasan = 'ok' and role = 'admin' from public.cek_sesi()), 'cek_sesi valid untuk admin');
commit;
select pg_temp.cek(public.cek_lockout('admin@cws.test') = 0 and not exists (select 1 from public.login_kunci where email = 'admin@cws.test'), 'Login berhasil mereset hitungan gagal');

-- Perangkat 2 login → perangkat 1 ditolak
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","session_id":"aaaaaaaa-0000-0000-0000-000000000002","email":"admin@cws.test"}', true);
select public.daftarkan_sesi('Laptop', null);
select pg_temp.cek((select valid from public.cek_sesi()), 'Perangkat 2 valid');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","session_id":"aaaaaaaa-0000-0000-0000-000000000001","email":"admin@cws.test"}', true);
select pg_temp.cek((select not valid and alasan = 'perangkat_lain' from public.cek_sesi()), 'Perangkat 1 ditolak: login di perangkat lain');
select pg_temp.cek(public.perpanjang_sesi() is null, 'Perangkat 1 tidak bisa memperpanjang sesi');
commit;

-- Tetap aktif & kedaluwarsa
update public.sesi_aktif set kedaluwarsa_pada = now() + interval '5 minutes' where user_id = '00000000-0000-0000-0000-0000000000a1';
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","session_id":"aaaaaaaa-0000-0000-0000-000000000002","email":"admin@cws.test"}', true);
select pg_temp.cek(public.perpanjang_sesi() > now() + interval '7 hours 59 minutes', 'Tetap aktif → diperpanjang 8 jam');
commit;
update public.sesi_aktif set kedaluwarsa_pada = now() - interval '1 minute' where user_id = '00000000-0000-0000-0000-0000000000a1';
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","session_id":"aaaaaaaa-0000-0000-0000-000000000002","email":"admin@cws.test"}', true);
select pg_temp.cek((select not valid and alasan = 'kedaluwarsa' from public.cek_sesi()), 'Lewat 8 jam → kedaluwarsa');
select pg_temp.cek((select alasan from public.cek_sesi()) = 'tidak_ada', 'Sesi kedaluwarsa dihapus');
select public.daftarkan_sesi(null, 'bukan-ip');
select public.akhiri_sesi();
select pg_temp.cek((select alasan from public.cek_sesi()) = 'tidak_ada', 'Logout menghapus sesi (IP tidak valid diabaikan)');
commit;

-- Motoris baru wajib ganti password
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","session_id":"bbbbbbbb-0000-0000-0000-000000000001","email":"cici@cws.test"}', true);
select public.daftarkan_sesi('HP Cici', null);
select pg_temp.cek((select valid and role = 'motoris' and wajib_ganti_password from public.cek_sesi()), 'Motoris baru: wajib ganti password');
select public.selesai_ganti_password();
select pg_temp.cek((select not wajib_ganti_password from public.cek_sesi()), 'Setelah ganti password flag hilang');
commit;

-- Motoris dinonaktifkan saat sesi berjalan
update public.profiles set status = 'nonaktif' where id_karyawan = 'KRY002';
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","session_id":"bbbbbbbb-0000-0000-0000-000000000001","email":"cici@cws.test"}', true);
select pg_temp.cek((select not valid and alasan = 'nonaktif' from public.cek_sesi()), 'Motoris nonaktif langsung ditolak');
commit;

-- Akun Auth tanpa profil
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","session_id":"cccccccc-0000-0000-0000-000000000001","email":"penyusup@x.test"}', true);
  if (select alasan from public.cek_sesi()) <> 'tidak_terdaftar' then raise exception 'GAGAL: tanpa profil'; end if;
  perform public.daftarkan_sesi(null, null);
  raise exception 'GAGAL: akun tanpa profil bisa daftarkan sesi';
exception when insufficient_privilege then raise notice 'OK  Akun Auth tanpa profil ditolak';
end $$;

do $$ begin
  set local role anon;
  perform * from public.cek_sesi();
  raise exception 'GAGAL: anon bisa memanggil cek_sesi';
exception when insufficient_privilege then raise notice 'OK  Anon tidak bisa memanggil fungsi sesi';
end $$;

begin;
set local role anon;
select pg_temp.cek((select count(*) from public.login_kunci) = 0, 'login_kunci tertutup untuk anon');
commit;

-- 12. Alur tambah karyawan (modul 4.5)
-- Supabase Auth admin.createUser: INSERT user dulu (app_metadata hanya provider),
-- lalu UPDATE app_metadata berisi role. Trigger AFTER INSERT tidak membuat profil,
-- jadi Server Action wajib membuat profil sendiri (upsert dengan sesi admin).
insert into auth.users (id, email, raw_app_meta_data)
values ('00000000-0000-0000-0000-0000000000d1', 'dodi@cws.test', '{"provider":"email","providers":["email"]}');
update auth.users
  set raw_app_meta_data = raw_app_meta_data || '{"role":"motoris","nama":"Dodi","id_karyawan":"KRY004"}'
  where id = '00000000-0000-0000-0000-0000000000d1';
select pg_temp.cek(not exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000000d1'),
  'createUser 2 tahap: trigger tidak membuat profil (perilaku yang ditangani action)');

-- Motoris tidak boleh membuat profil
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
  insert into public.profiles (id, nama, email, role, id_karyawan)
  values ('00000000-0000-0000-0000-0000000000d1', 'Dodi', 'dodi@cws.test', 'motoris', 'KRY004');
  raise exception 'GAGAL: motoris bisa membuat profil';
exception when insufficient_privilege then raise notice 'OK  Motoris tidak bisa membuat profil';
end $$;

-- Admin membuat profil lengkap dengan upsert (seperti tambahKaryawan)
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into public.profiles (id, id_karyawan, nama, email, role, dso, jabatan, no_hp, tanggal_masuk, bank, no_rek, status, wajib_ganti_password)
values ('00000000-0000-0000-0000-0000000000d1', 'KRY004', 'Dodi', 'dodi@cws.test', 'motoris', 'Kuningan', 'Motorist Office',
        '081200000004', '2026-10-01', 'BRI', '1234567890', 'aktif', true)
on conflict (id) do update set
  id_karyawan = excluded.id_karyawan, nama = excluded.nama, email = excluded.email, role = excluded.role,
  dso = excluded.dso, jabatan = excluded.jabatan, no_hp = excluded.no_hp, tanggal_masuk = excluded.tanggal_masuk,
  bank = excluded.bank, no_rek = excluded.no_rek, status = excluded.status, wajib_ganti_password = excluded.wajib_ganti_password;
select pg_temp.cek((select bank = 'BRI' and wajib_ganti_password and role = 'motoris' from public.profiles where id = '00000000-0000-0000-0000-0000000000d1'),
  'Admin membuat profil lengkap lewat upsert');
select pg_temp.cek((select count(*) from public.audit_log where tabel = 'profiles' and aksi = 'INSERT'
                    and record_id = '00000000-0000-0000-0000-0000000000d1'
                    and oleh = '00000000-0000-0000-0000-0000000000a1') = 1,
  'Pembuatan profil tercatat di audit atas nama admin');
commit;

-- Upsert ulang (mis. bila trigger ikut membuat profil) tetap aman dan tidak dobel
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into public.profiles (id, id_karyawan, nama, email, role)
values ('00000000-0000-0000-0000-0000000000d1', 'KRY004', 'Dodi S', 'dodi@cws.test', 'motoris')
on conflict (id) do update set nama = excluded.nama;
select pg_temp.cek((select count(*) from public.profiles where id_karyawan = 'KRY004') = 1
               and (select nama from public.profiles where id_karyawan = 'KRY004') = 'Dodi S', 'Upsert ulang tidak membuat profil dobel');
commit;

-- ID karyawan dan email dobel ditolak (dipetakan action ke pesan ramah)
do $$ begin
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000d2', 'lain@cws.test');
  insert into public.profiles (id, id_karyawan, nama, email, role)
  values ('00000000-0000-0000-0000-0000000000d2', 'KRY004', 'Lain', 'lain@cws.test', 'motoris');
  raise exception 'GAGAL: id_karyawan dobel diterima';
exception when unique_violation then raise notice 'OK  ID karyawan dobel ditolak (23505)';
end $$;
do $$ begin
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000d3', 'Dodi@CWS.test');
  insert into public.profiles (id, id_karyawan, nama, email, role)
  values ('00000000-0000-0000-0000-0000000000d3', 'KRY005', 'Dodi Kembar', 'Dodi@CWS.test', 'motoris');
  raise exception 'GAGAL: email dobel beda huruf diterima';
exception when unique_violation then raise notice 'OK  Email dobel (beda huruf) ditolak saat tambah';
end $$;

-- Motoris baru langsung bisa login dan wajib ganti password
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","session_id":"dddddddd-0000-0000-0000-000000000001","email":"dodi@cws.test"}', true);
select public.daftarkan_sesi('HP Dodi', null);
select pg_temp.cek((select valid and role = 'motoris' and wajib_ganti_password from public.cek_sesi()), 'Karyawan baru: login valid & wajib ganti password');
commit;

-- Nonaktifkan oleh admin → sesi berikutnya ditolak
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set status = 'nonaktif' where id = '00000000-0000-0000-0000-0000000000d1';
delete from public.sesi_aktif where user_id = '00000000-0000-0000-0000-0000000000d1';
select pg_temp.cek(not exists (select 1 from public.sesi_aktif where user_id = '00000000-0000-0000-0000-0000000000d1'), 'Admin bisa menghapus sesi karyawan');
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","session_id":"dddddddd-0000-0000-0000-000000000001","email":"dodi@cws.test"}', true);
select pg_temp.cek((select not valid and alasan = 'nonaktif' from public.cek_sesi()), 'Karyawan dinonaktifkan: sesi ditolak');
commit;

-- Motoris tidak bisa menghapus sesi orang lain
insert into public.sesi_aktif (user_id, session_id, kedaluwarsa_pada)
values ('00000000-0000-0000-0000-0000000000b2', 'bbbbbbbb-0000-0000-0000-000000000009', now() + interval '1 hour')
on conflict (user_id) do nothing;
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
delete from public.sesi_aktif;
commit;
select pg_temp.cek(exists (select 1 from public.sesi_aktif where user_id = '00000000-0000-0000-0000-0000000000b2'),
  'Motoris tidak bisa menghapus sesi orang lain');

-- 13. Produk & harga admin (0014)
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.cek(
  (select kode from public.tambah_produk('rokok', null, 'ROKOK UJI', 'ROKOK UJI 12', null, 'bks', 200, true, 5, null, 99, 18000, '2026-10-01')) like 'RKK%',
  'Tambah produk rokok: kode otomatis RKK');
select pg_temp.cek(
  (select (ph.harga, ph.berlaku_mulai, ph.dibuat_oleh) = (18000::bigint, date '2026-10-01', '00000000-0000-0000-0000-0000000000a1'::uuid)
   from produk_harga ph join produk p on p.id = ph.produk_id where p.nama = 'ROKOK UJI'),
  'Harga awal tersimpan, dibuat_oleh = admin');
select pg_temp.cek(
  (select kode from public.tambah_produk('rokok', ' rku ', 'ROKOK KODE UJI', null, null, 'bks', null, false, null, 'gdp', 0, 15000, null)) = 'RKU',
  'Kode manual dirapikan (huruf besar, tanpa spasi)');
select pg_temp.cek(
  (select berlaku_mulai from produk_harga ph join produk p on p.id = ph.produk_id where p.kode = 'RKU') = public.hari_ini_jakarta(),
  'Tanggal berlaku kosong → hari ini WIB');
commit;

do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.tambah_produk('gonusa', null, 'GONUSA GAGAL UJI', null, null, 'pcs', null, false, null, null, 0, 0, '2026-10-01');
  raise exception 'GAGAL: harga 0 diterima';
exception when check_violation then raise notice 'OK  Harga 0 ditolak';
end $$;
select pg_temp.cek(not exists (select 1 from produk where nama = 'GONUSA GAGAL UJI'), 'Harga gagal → produk tidak tertinggal');

do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.tambah_produk('rokok', null, 'ROKOK KOPI UJI', null, null, 'bks', null, false, null, 'kopi', 0, 10000, null);
  raise exception 'GAGAL: rokok berperan kopi diterima';
exception when check_violation then raise notice 'OK  Peran kopi hanya untuk Gonusa';
end $$;

-- Koreksi salah ketik: DSP 22.900 (2025-01-01) → 22.950; rekap lama tetap 22.900 (snapshot).
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.koreksi_harga_produk(
    (select ph.id from public.produk_harga ph join public.produk p on p.id = ph.produk_id where p.kode = 'DSP' and ph.berlaku_mulai = '2025-01-01'),
    22950, '2025-01-01', '  ');
  raise exception 'GAGAL: koreksi tanpa alasan diterima';
exception when invalid_parameter_value then raise notice 'OK  Koreksi harga wajib alasan';
end $$;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select public.koreksi_harga_produk(
  (select ph.id from produk_harga ph join produk p on p.id = ph.produk_id where p.kode = 'DSP' and ph.berlaku_mulai = '2025-01-01'),
  22950, '2025-01-01', 'Salah ketik uji');
commit;
select pg_temp.cek(public.harga_produk_pada((select id from produk where kode = 'DSP'), '2026-10-31') = 22950, 'Koreksi harga DSP → 22.950');
select pg_temp.cek(
  (select count(*) from audit_log where tabel = 'produk_harga' and aksi = 'UPDATE' and alasan = 'Salah ketik uji'
     and oleh = '00000000-0000-0000-0000-0000000000a1') = 1,
  'Koreksi harga tercatat di audit dengan alasan & pelaku');
select pg_temp.cek(
  (select i.harga from rekap_harian_item i join produk p on p.id = i.produk_id
   where p.kode = 'DSP' and i.rekap_id = '22222222-0000-0000-0000-000000000001') = 22900,
  'Rekap lama tidak ikut berubah (harga snapshot)');

do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
  perform public.tambah_produk('rokok', null, 'MOTORIS UJI', null, null, 'bks', null, false, null, null, 0, 1000, null);
  raise exception 'GAGAL: motoris bisa tambah produk';
exception when insufficient_privilege then raise notice 'OK  Motoris tidak bisa tambah produk';
end $$;

do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
  perform public.koreksi_harga_produk((select id from public.produk_harga limit 1), 1, '2025-01-01', 'Coba-coba');
  raise exception 'GAGAL: motoris bisa koreksi harga';
exception when insufficient_privilege then raise notice 'OK  Motoris tidak bisa koreksi harga';
end $$;

-- 14. Periode & target KPI admin (0015)
-- Data: Budi (b1) & Cici (b2) motoris aktif, Dodi (d1) nonaktif. Okt 2026 aktif dengan 2 target.
update profiles set status = 'aktif' where id_karyawan = 'KRY002';

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into periode_kpi (id, bulan, tahun, tgl_mulai, tgl_selesai) values
 ('11111111-0000-0000-0000-000000000003', 3, 2026, '2026-03-01', '2026-04-04'),
 ('11111111-0000-0000-0000-000000000004', 4, 2026, '2026-04-05', '2026-04-30');
select pg_temp.cek((select count(*) from periode_kpi where status = 'nonaktif' and bulan in (3, 4) and tahun = 2026) = 2, 'Periode baru default nonaktif');
select pg_temp.cek((select hk_target from periode_kpi where id = '11111111-0000-0000-0000-000000000003') = 25
               and (select hk_target from periode_kpi where id = '11111111-0000-0000-0000-000000000004') = 19,
  'HK otomatis: Maret (1 Mar–4 Apr) = 25, April (5–30 Apr) = 19');
select pg_temp.cek((select jumlah_target from v_periode_kpi where id = '11111111-0000-0000-0000-000000000001') = 2
               and (select jumlah_target from v_periode_kpi where id = '11111111-0000-0000-0000-000000000003') = 0,
  'v_periode_kpi: jumlah target terisi');

select public.aktifkan_periode('11111111-0000-0000-0000-000000000003');
select pg_temp.cek((select count(*) from periode_kpi where status = 'aktif') = 1
               and (select status from periode_kpi where id = '11111111-0000-0000-0000-000000000003') = 'aktif'
               and (select status from periode_kpi where id = '11111111-0000-0000-0000-000000000001') = 'nonaktif',
  'aktifkan_periode: Maret aktif, Okt otomatis nonaktif, tetap satu aktif');
select public.aktifkan_periode('11111111-0000-0000-0000-000000000001');
select pg_temp.cek((select id from periode_kpi where status = 'aktif') = '11111111-0000-0000-0000-000000000001', 'aktifkan_periode kembali ke Okt');

-- Insert baru tanpa alasan; hk kosong → hk_target periode.
select pg_temp.cek(public.simpan_target_massal('11111111-0000-0000-0000-000000000003',
  '[{"karyawan_id":"00000000-0000-0000-0000-0000000000b1","ec_p1":20,"ec_p2":10,"ec_gdp":5,"omset":60,"call":40,"kopi":30,"hk":25},
    {"karyawan_id":"00000000-0000-0000-0000-0000000000b2","ec_p1":18,"call":35,"kopi":20}]', null)
  = '{"ditambah":2,"diubah":0,"dilewati":0}'::jsonb, 'Simpan massal: 2 target baru tanpa alasan');
select pg_temp.cek((select (call, hk) = (40::numeric, 25) from target_kpi where periode_id = '11111111-0000-0000-0000-000000000003' and karyawan_id = '00000000-0000-0000-0000-0000000000b1'),
  'Call 40 & HK 25 tersimpan');
select pg_temp.cek((select (ec_p2, hk) = (0::numeric, 25) from target_kpi where periode_id = '11111111-0000-0000-0000-000000000003' and karyawan_id = '00000000-0000-0000-0000-0000000000b2'),
  'Nilai kosong = 0, HK kosong = HK target periode (25)');
select pg_temp.cek(public.simpan_target_massal('11111111-0000-0000-0000-000000000003',
  '[{"karyawan_id":"00000000-0000-0000-0000-0000000000b1","ec_p1":20,"ec_p2":10,"ec_gdp":5,"omset":60,"call":40,"kopi":30,"hk":25}]', null)
  = '{"ditambah":0,"diubah":0,"dilewati":1}'::jsonb, 'Nilai sama → dilewati, tanpa alasan');
commit;

-- Ubah tanpa alasan ditolak, tidak ada yang tertulis.
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.simpan_target_massal('11111111-0000-0000-0000-000000000003',
    '[{"karyawan_id":"00000000-0000-0000-0000-0000000000b1","ec_p1":21,"ec_p2":10,"ec_gdp":5,"omset":60,"call":40,"kopi":30,"hk":25}]', '  ');
  raise exception 'GAGAL: ubah target tanpa alasan diterima';
exception when invalid_parameter_value then raise notice 'OK  Ubah target wajib alasan';
end $$;
select pg_temp.cek((select ec_p1 from target_kpi where periode_id = '11111111-0000-0000-0000-000000000003' and karyawan_id = '00000000-0000-0000-0000-0000000000b1') = 20,
  'Ubah ditolak → nilai lama utuh');

do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.simpan_target_massal('11111111-0000-0000-0000-000000000004', '[{"karyawan_id":"00000000-0000-0000-0000-0000000000b1","ec_p1":20.5}]', null);
  raise exception 'GAGAL: EC P1 desimal diterima';
exception when invalid_text_representation then raise notice 'OK  EC P1 desimal ditolak';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.simpan_target_massal('11111111-0000-0000-0000-000000000004', '[{"karyawan_id":"00000000-0000-0000-0000-0000000000b1","call":40.5}]', null);
  raise exception 'GAGAL: Call desimal diterima';
exception when invalid_text_representation then raise notice 'OK  Call desimal ditolak (simpan massal)';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  update public.target_kpi set call = 40.5 where karyawan_id = '00000000-0000-0000-0000-0000000000b1';
  raise exception 'GAGAL: Call desimal diterima lewat update langsung';
exception when check_violation then raise notice 'OK  Call desimal ditolak constraint (update langsung)';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.simpan_target_massal('11111111-0000-0000-0000-000000000004', '[{"karyawan_id":"00000000-0000-0000-0000-0000000000b1","hk":2.5}]', null);
  raise exception 'GAGAL: HK desimal diterima';
exception when invalid_text_representation then raise notice 'OK  HK desimal ditolak';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.simpan_target_massal('11111111-0000-0000-0000-000000000004', '[{"karyawan_id":"00000000-0000-0000-0000-0000000000b1","call":-1}]', null);
  raise exception 'GAGAL: nilai negatif diterima';
exception when check_violation then raise notice 'OK  Nilai negatif ditolak';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.simpan_target_massal('11111111-0000-0000-0000-000000000004', '[{"karyawan_id":"00000000-0000-0000-0000-0000000000d1","call":40}]', null);
  raise exception 'GAGAL: target untuk karyawan nonaktif diterima';
exception when raise_exception then
  if sqlerrm not like '%bukan motoris aktif%' then raise; end if;
  raise notice 'OK  Target untuk karyawan nonaktif ditolak';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.simpan_target_massal('11111111-0000-0000-0000-000000000004', '[{"karyawan_id":"00000000-0000-0000-0000-0000000000a1","call":40}]', null);
  raise exception 'GAGAL: target untuk admin diterima';
exception when raise_exception then
  if sqlerrm not like '%bukan motoris aktif%' then raise; end if;
  raise notice 'OK  Target untuk admin ditolak';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.simpan_target_massal('11111111-0000-0000-0000-000000000004',
    '[{"karyawan_id":"00000000-0000-0000-0000-0000000000b1","call":40},{"karyawan_id":"00000000-0000-0000-0000-0000000000b1","call":41}]', null);
  raise exception 'GAGAL: karyawan dobel dalam satu simpan diterima';
exception when invalid_text_representation then raise notice 'OK  Karyawan dobel dalam satu simpan ditolak';
end $$;
select pg_temp.cek((select count(*) from target_kpi where periode_id = '11111111-0000-0000-0000-000000000004') = 0, 'Simpan gagal → April tetap kosong');

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
-- Ubah dengan alasan → audit; insert ikut di simpan yang sama.
select pg_temp.cek(public.simpan_target_massal('11111111-0000-0000-0000-000000000003',
  '[{"karyawan_id":"00000000-0000-0000-0000-0000000000b1","ec_p1":21,"ec_p2":10,"ec_gdp":5,"omset":60,"call":40,"kopi":30,"hk":25}]',
  'Revisi target Maret uji') = '{"ditambah":0,"diubah":1,"dilewati":0}'::jsonb, 'Ubah dengan alasan diterima');
select pg_temp.cek((select count(*) from audit_log where tabel = 'target_kpi' and aksi = 'UPDATE' and alasan = 'Revisi target Maret uji'
                    and oleh = '00000000-0000-0000-0000-0000000000a1') = 1, 'Ubah target tercatat di audit dengan alasan & pelaku');
-- Mode "lewati yang sudah ada" (salin): beda nilai tetap dilewati tanpa alasan.
select pg_temp.cek(public.simpan_target_massal('11111111-0000-0000-0000-000000000003',
  '[{"karyawan_id":"00000000-0000-0000-0000-0000000000b2","ec_p1":99,"call":99,"kopi":99}]', null, false)
  = '{"ditambah":0,"diubah":0,"dilewati":1}'::jsonb
  and (select ec_p1 from target_kpi where periode_id = '11111111-0000-0000-0000-000000000003' and karyawan_id = '00000000-0000-0000-0000-0000000000b2') = 18,
  'p_timpa = false melewati target yang sudah ada');

-- Periode ditutup: simpan ditolak; boleh dibuka kembali.
update periode_kpi set status = 'ditutup' where id = '11111111-0000-0000-0000-000000000004';
commit;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.simpan_target_massal('11111111-0000-0000-0000-000000000004', '[{"karyawan_id":"00000000-0000-0000-0000-0000000000b1","call":40}]', null);
  raise exception 'GAGAL: simpan target di periode ditutup diterima';
exception when raise_exception then
  if sqlerrm not like '%sudah ditutup%' then raise; end if;
  raise notice 'OK  Simpan target di periode ditutup ditolak';
end $$;

-- Hapus target: wajib alasan, soft delete, audit.
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.hapus_target((select id from public.target_kpi where periode_id = '11111111-0000-0000-0000-000000000003'
                               and karyawan_id = '00000000-0000-0000-0000-0000000000b1' and dihapus_pada is null), '');
  raise exception 'GAGAL: hapus target tanpa alasan diterima';
exception when invalid_parameter_value then raise notice 'OK  Hapus target wajib alasan';
end $$;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
update periode_kpi set status = 'nonaktif' where id = '11111111-0000-0000-0000-000000000004';
select pg_temp.cek((select status from periode_kpi where id = '11111111-0000-0000-0000-000000000004') = 'nonaktif', 'Periode ditutup boleh dibuka kembali');
select public.hapus_target((select id from target_kpi where periode_id = '11111111-0000-0000-0000-000000000003'
                            and karyawan_id = '00000000-0000-0000-0000-0000000000b1' and dihapus_pada is null), 'Salah orang uji');
select pg_temp.cek((select count(*) from target_kpi where periode_id = '11111111-0000-0000-0000-000000000003' and dihapus_pada is not null) = 1
               and (select jumlah_target from v_periode_kpi where id = '11111111-0000-0000-0000-000000000003') = 1,
  'Hapus target = soft delete; jumlah target terisi berkurang');
select pg_temp.cek((select count(*) from audit_log where tabel = 'target_kpi' and aksi = 'UPDATE' and alasan = 'Salah orang uji') = 1, 'Hapus target tercatat di audit dengan alasan');
select pg_temp.cek(public.simpan_target_massal('11111111-0000-0000-0000-000000000003',
  '[{"karyawan_id":"00000000-0000-0000-0000-0000000000b1","ec_p1":20,"call":40,"kopi":30}]', null)
  = '{"ditambah":1,"diubah":0,"dilewati":0}'::jsonb, 'Setelah soft delete target boleh diisi ulang');
-- Hapus periode: tanpa target boleh, punya target ditolak FK.
delete from periode_kpi where id = '11111111-0000-0000-0000-000000000004';
select pg_temp.cek(not exists (select 1 from periode_kpi where id = '11111111-0000-0000-0000-000000000004'), 'Periode tanpa target boleh dihapus');
commit;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  delete from public.periode_kpi where id = '11111111-0000-0000-0000-000000000003';
  raise exception 'GAGAL: periode bertarget terhapus';
exception when foreign_key_violation then raise notice 'OK  Periode yang punya target tidak bisa dihapus (23503)';
end $$;

-- Motoris: tidak bisa menulis target / mengaktifkan periode; hanya melihat target miliknya.
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
  perform public.simpan_target_massal('11111111-0000-0000-0000-000000000003', '[{"karyawan_id":"00000000-0000-0000-0000-0000000000b1","call":99}]', 'Coba-coba');
  raise exception 'GAGAL: motoris bisa simpan target';
exception when insufficient_privilege then raise notice 'OK  Motoris tidak bisa simpan target massal';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
  perform public.aktifkan_periode('11111111-0000-0000-0000-000000000003');
  raise exception 'GAGAL: motoris bisa aktifkan periode';
exception when insufficient_privilege then raise notice 'OK  Motoris tidak bisa aktifkan periode';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
  perform public.hapus_target((select id from public.target_kpi limit 1), 'Coba-coba');
  raise exception 'GAGAL: motoris bisa hapus target';
exception when insufficient_privilege then raise notice 'OK  Motoris tidak bisa hapus target';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
  insert into public.target_kpi (periode_id, karyawan_id, call) values ('11111111-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000b1', 99);
  raise exception 'GAGAL: motoris bisa insert target langsung';
exception when insufficient_privilege then raise notice 'OK  Motoris tidak bisa insert target langsung';
end $$;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
update target_kpi set call = 99;
select pg_temp.cek((select count(*) from target_kpi) = 2
               and not exists (select 1 from target_kpi where karyawan_id <> '00000000-0000-0000-0000-0000000000b1' or dihapus_pada is not null),
  'Motoris: hanya target miliknya (Okt + Maret), target terhapus & milik orang lain tersembunyi');
select pg_temp.cek(not exists (select 1 from target_kpi where call = 99), 'Motoris tidak bisa ubah target');
select pg_temp.cek((select count(*) from v_periode_kpi) >= 2, 'Motoris boleh membaca periode');
commit;

-- 15. Bon stok admin (0016)
-- Data: Budi (b1) & Cici (b2) motoris aktif, Dodi (d1) nonaktif, KOP nonaktif (bagian 10).
-- Senin 2 Nov 2026 = hari kerja; Sabtu 31 Okt 2026 ditolak.
-- Galat bisnis memakai P0001 (raise_exception), sama dengan raise 'GAGAL' → pesan GAGAL dilempar ulang.
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.cek(public.generate_bon_awal('2026-11-02',
  jsonb_build_array(
    jsonb_build_object('produk_id', (select id from produk where kode = 'DSP'), 'qty', 10),
    jsonb_build_object('produk_id', (select id from produk where kode = 'RTD'), 'qty', 6)),
  array['00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2']::uuid[])
  = '{"dibuat":4,"dilewati":0}'::jsonb, 'Generate: 2 motoris × (DSP rokok + RTD Gonusa) = 4 bon awal');
select pg_temp.cek((select count(*) from stok_mutasi m join produk p on p.id = m.produk_id
                    where m.tanggal = '2026-11-02' and m.jenis = 'bon_awal' and p.kategori = 'gonusa') = 2, 'Gonusa ikut di-bon');
-- Ulang dengan qty lain + DCK baru: yang sudah ada dilewati, tidak ditimpa.
select pg_temp.cek(public.generate_bon_awal('2026-11-02',
  jsonb_build_array(
    jsonb_build_object('produk_id', (select id from produk where kode = 'DSP'), 'qty', 99),
    jsonb_build_object('produk_id', (select id from produk where kode = 'DCK'), 'qty', 15)),
  array['00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2']::uuid[])
  = '{"dibuat":2,"dilewati":2}'::jsonb, 'Generate ulang: DSP dilewati (2), DCK dibuat (2)');
select pg_temp.cek((select bon_awal from v_stok_harian v join produk p on p.id = v.produk_id
                    where v.tanggal = '2026-11-02' and p.kode = 'DSP' and v.karyawan_id = '00000000-0000-0000-0000-0000000000b1') = 10,
  'Bon awal DSP Budi tetap 10 (tidak ditimpa 99)');
select pg_temp.cek((select qty_per_motoris from bon_stok_harian b join produk p on p.id = b.produk_id
                    where b.tanggal = '2026-11-02' and p.kode = 'DSP') = 10, 'qty_per_motoris DSP tetap 10 (semua dilewati)');
select pg_temp.cek(not exists (select 1 from audit_log where tabel = 'stok_mutasi'), 'Insert stok_mutasi (generate) tidak diaudit');
select pg_temp.cek((select count(*) from audit_log where tabel = 'bon_stok_harian' and aksi = 'INSERT') = 3, 'bon_stok_harian diaudit (DSP, RTD, DCK)');
commit;

do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.generate_bon_awal('2026-10-31',
    jsonb_build_array(jsonb_build_object('produk_id', (select id from public.produk where kode = 'DSP'), 'qty', 10)),
    array['00000000-0000-0000-0000-0000000000b1']::uuid[]);
  raise exception 'GAGAL: generate hari Sabtu diterima';
exception when raise_exception then
  if sqlerrm like 'GAGAL%' then raise; end if;
  raise notice 'OK  Generate hari Sabtu ditolak';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.generate_bon_awal('2026-11-03',
    jsonb_build_array(jsonb_build_object('produk_id', (select id from public.produk where kode = 'DSP'), 'qty', 10)),
    array['00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000d1']::uuid[]);
  raise exception 'GAGAL: generate ke motoris nonaktif diterima';
exception when raise_exception then
  if sqlerrm like 'GAGAL%' then raise; end if;
  raise notice 'OK  Generate ke motoris nonaktif ditolak';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.generate_bon_awal('2026-11-03',
    jsonb_build_array(jsonb_build_object('produk_id', (select id from public.produk where kode = 'DSP'), 'qty', 10)),
    array['00000000-0000-0000-0000-0000000000a1']::uuid[]);
  raise exception 'GAGAL: generate ke admin diterima';
exception when raise_exception then
  if sqlerrm like 'GAGAL%' then raise; end if;
  raise notice 'OK  Generate ke admin ditolak';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.generate_bon_awal('2026-11-03',
    jsonb_build_array(jsonb_build_object('produk_id', (select id from public.produk where kode = 'KOP'), 'qty', 5)),
    array['00000000-0000-0000-0000-0000000000b1']::uuid[]);
  raise exception 'GAGAL: generate produk nonaktif diterima';
exception when raise_exception then
  if sqlerrm like 'GAGAL%' then raise; end if;
  raise notice 'OK  Generate produk nonaktif ditolak';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.generate_bon_awal('2026-11-03',
    jsonb_build_array(jsonb_build_object('produk_id', (select id from public.produk where kode = 'DSP'), 'qty', -1)),
    array['00000000-0000-0000-0000-0000000000b1']::uuid[]);
  raise exception 'GAGAL: qty negatif diterima';
exception when raise_exception then
  if sqlerrm like 'GAGAL%' then raise; end if;
  raise notice 'OK  Generate qty negatif ditolak';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.generate_bon_awal('2026-11-03',
    jsonb_build_array(jsonb_build_object('produk_id', (select id from public.produk where kode = 'DSP'), 'qty', 2.5)),
    array['00000000-0000-0000-0000-0000000000b1']::uuid[]);
  raise exception 'GAGAL: qty desimal diterima';
exception when raise_exception then
  if sqlerrm like 'GAGAL%' then raise; end if;
  raise notice 'OK  Generate qty desimal ditolak';
end $$;
select pg_temp.cek(not exists (select 1 from stok_mutasi where tanggal = '2026-11-03'), 'Generate gagal tidak menulis apa pun');

-- Rekap simulasi (modul 4.4): Budi DSP terjual 12, N+ 1.
insert into stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty)
select '00000000-0000-0000-0000-0000000000b1', p.id, '2026-11-02', x.jenis::jenis_mutasi_stok, x.qty
from (values ('terjual', -12), ('nplus', -1)) x(jenis, qty) cross join produk p where p.kode = 'DSP';

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
-- Penambahan 5 → baris baru; bon awal DSP Budi 10 → sisa 10 + 5 − 12 − 1 = 2.
select pg_temp.cek(public.simpan_bon_karyawan('2026-11-02', '00000000-0000-0000-0000-0000000000b1',
  jsonb_build_array(jsonb_build_object('produk_id', (select id from produk where kode = 'DSP'), 'bon_awal', 10, 'penambahan', 5)))
  = '{"diubah":0,"ditambah":1}'::jsonb, 'Penambahan 5 tersimpan, bon awal sama → tidak diubah');
select pg_temp.cek((select (bon_awal, penambahan, terjual, nplus, sisa) = (10, 5, 12, 1, 2) from v_stok_harian v join produk p on p.id = v.produk_id
                    where v.tanggal = '2026-11-02' and p.kode = 'DSP' and v.karyawan_id = '00000000-0000-0000-0000-0000000000b1'),
  'v_stok_harian: bon 10 + tambah 5 − terjual 12 − N+ 1 = sisa 2 (N+ terpisah)');
-- Penambahan kedua → baris kedua, dibuat_oleh admin.
select public.simpan_bon_karyawan('2026-11-02', '00000000-0000-0000-0000-0000000000b1',
  jsonb_build_array(jsonb_build_object('produk_id', (select id from produk where kode = 'DSP'), 'penambahan', 3)));
select pg_temp.cek((select count(*) from stok_mutasi m join produk p on p.id = m.produk_id
                    where m.tanggal = '2026-11-02' and p.kode = 'DSP' and m.jenis = 'penambahan'
                      and m.karyawan_id = '00000000-0000-0000-0000-0000000000b1'
                      and m.dibuat_oleh = '00000000-0000-0000-0000-0000000000a1') = 2,
  'Penambahan = 2 baris baru dengan dibuat_oleh admin (tidak menimpa)');
-- Ubah bon awal Budi 10 → 8: sisa 8 + 8 − 13 = 3; Cici tetap 10.
select pg_temp.cek(public.simpan_bon_karyawan('2026-11-02', '00000000-0000-0000-0000-0000000000b1',
  jsonb_build_array(jsonb_build_object('produk_id', (select id from produk where kode = 'DSP'), 'bon_awal', 8)))
  = '{"diubah":1,"ditambah":0}'::jsonb, 'Bon awal Budi diubah ke 8');
select pg_temp.cek((select sisa from v_stok_harian v join produk p on p.id = v.produk_id
                    where v.tanggal = '2026-11-02' and p.kode = 'DSP' and v.karyawan_id = '00000000-0000-0000-0000-0000000000b1') = 3
               and (select bon_awal from v_stok_harian v join produk p on p.id = v.produk_id
                    where v.tanggal = '2026-11-02' and p.kode = 'DSP' and v.karyawan_id = '00000000-0000-0000-0000-0000000000b2') = 10,
  'Sisa Budi = 3; bon awal Cici tetap 10');
select pg_temp.cek((select count(*) from audit_log where tabel = 'stok_mutasi' and aksi = 'UPDATE') = 1, 'Ubah bon awal tercatat di audit');
commit;

-- Bon awal 4 → sisa 4 + 8 − 13 = −1 → ditolak; penambahan DCK di simpan yang sama ikut batal.
do $$
declare v_pesan text;
begin
  begin
    set local role authenticated;
    perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
    perform public.simpan_bon_karyawan('2026-11-02', '00000000-0000-0000-0000-0000000000b1',
      jsonb_build_array(
        jsonb_build_object('produk_id', (select id from public.produk where kode = 'DCK'), 'penambahan', 4),
        jsonb_build_object('produk_id', (select id from public.produk where kode = 'DSP'), 'bon_awal', 4)));
    raise exception 'GAGAL: bon awal yang membuat sisa < 0 diterima';
  exception when raise_exception then
    get stacked diagnostics v_pesan = message_text;
  end;
  if v_pesan not like '%sisa menjadi -1%minimal 5%' then
    raise exception 'GAGAL: pesan tidak sesuai: %', v_pesan;
  end if;
  raise notice 'OK  Bon awal yang membuat sisa < 0 ditolak: %', v_pesan;
end $$;
select pg_temp.cek((select bon_awal from v_stok_harian v join produk p on p.id = v.produk_id
                    where v.tanggal = '2026-11-02' and p.kode = 'DSP' and v.karyawan_id = '00000000-0000-0000-0000-0000000000b1') = 8
               and not exists (select 1 from stok_mutasi m join produk p on p.id = m.produk_id
                               where m.tanggal = '2026-11-02' and p.kode = 'DCK' and m.jenis = 'penambahan'),
  'Simpan gagal: bon awal tetap 8, penambahan DCK tidak tersimpan');
-- Keputusan No. 20: penambahan boleh untuk produk aktif di luar bon awal (LBD tidak di-generate).
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.cek(public.simpan_bon_karyawan('2026-11-02', '00000000-0000-0000-0000-0000000000b1',
  jsonb_build_array(jsonb_build_object('produk_id', (select id from produk where kode = 'LBD'), 'penambahan', 4)))
  = '{"diubah":0,"ditambah":1}'::jsonb, 'Penambahan LBD di luar bon awal diterima');
select pg_temp.cek((select (bon_awal, penambahan, sisa) = (0, 4, 4) from v_stok_harian v join produk p on p.id = v.produk_id
                    where v.tanggal = '2026-11-02' and p.kode = 'LBD' and v.karyawan_id = '00000000-0000-0000-0000-0000000000b1'),
  'LBD Budi: bon awal 0 + penambahan 4 = sisa 4');
select pg_temp.cek(not exists (select 1 from stok_mutasi m join produk p on p.id = m.produk_id
                               where m.tanggal = '2026-11-02' and p.kode = 'LBD' and m.jenis = 'bon_awal'),
  'Penambahan di luar bon awal tidak membuat baris bon_awal');
select public.hapus_penambahan((select m.id from stok_mutasi m join produk p on p.id = m.produk_id
  where m.tanggal = '2026-11-02' and p.kode = 'LBD' and m.jenis = 'penambahan'
    and m.karyawan_id = '00000000-0000-0000-0000-0000000000b1'));
select pg_temp.cek(not exists (select 1 from v_stok_harian v join produk p on p.id = v.produk_id
                               where v.tanggal = '2026-11-02' and p.kode = 'LBD' and v.karyawan_id = '00000000-0000-0000-0000-0000000000b1'),
  'Hapus penambahan LBD → stok kembali 0');
select public.simpan_bon_karyawan('2026-11-02', '00000000-0000-0000-0000-0000000000b2',
  jsonb_build_array(jsonb_build_object('produk_id', (select id from produk where kode = 'LBD'), 'penambahan', 4)));
commit;

-- Rekap simulasi: Cici LBD terjual 3 dari 4 → sisa 1; terjual lagi 2 melebihi sisa → ditolak.
insert into stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty)
select '00000000-0000-0000-0000-0000000000b2', id, '2026-11-02', 'terjual', -3 from produk where kode = 'LBD';
do $$
declare v_pesan text;
begin
  begin
    insert into public.stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty)
    select '00000000-0000-0000-0000-0000000000b2', id, '2026-11-02', 'terjual', -2 from public.produk where kode = 'LBD';
    perform public.pastikan_sisa_stok('00000000-0000-0000-0000-0000000000b2', (select id from public.produk where kode = 'LBD'), '2026-11-02');
    raise exception 'GAGAL: terjual melebihi sisa penambahan diterima';
  exception when raise_exception then
    get stacked diagnostics v_pesan = message_text;
  end;
  if v_pesan not like '%sisa menjadi -1%Stok kurang 1%' then
    raise exception 'GAGAL: pesan tidak sesuai: %', v_pesan;
  end if;
  raise notice 'OK  Terjual dibatasi sisa penambahan (bon awal 0): %', v_pesan;
end $$;
select pg_temp.cek((select sisa from v_stok_harian v join produk p on p.id = v.produk_id
                    where v.tanggal = '2026-11-02' and p.kode = 'LBD' and v.karyawan_id = '00000000-0000-0000-0000-0000000000b2') = 1,
  'LBD Cici tetap sisa 1');
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.hapus_penambahan((select m.id from public.stok_mutasi m join public.produk p on p.id = m.produk_id
    where m.tanggal = '2026-11-02' and p.kode = 'LBD' and m.jenis = 'penambahan'
      and m.karyawan_id = '00000000-0000-0000-0000-0000000000b2'));
  raise exception 'GAGAL: hapus penambahan LBD yang sudah terjual diterima';
exception when raise_exception then
  if sqlerrm like 'GAGAL%' then raise; end if;
  raise notice 'OK  Hapus penambahan di luar bon awal yang sudah terjual ditolak';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.simpan_bon_karyawan('2026-11-02', '00000000-0000-0000-0000-0000000000b1',
    jsonb_build_array(jsonb_build_object('produk_id', (select id from public.produk where kode = 'LBD'), 'bon_awal', 5)));
  raise exception 'GAGAL: bon awal produk tanpa generate diterima';
exception when raise_exception then
  if sqlerrm like 'GAGAL%' then raise; end if;
  raise notice 'OK  Bon awal > 0 tanpa generate ditolak (pakai penambahan)';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.simpan_bon_karyawan('2026-11-02', '00000000-0000-0000-0000-0000000000b1',
    jsonb_build_array(jsonb_build_object('produk_id', (select id from public.produk where kode = 'KOP'), 'penambahan', 2)));
  raise exception 'GAGAL: penambahan produk nonaktif diterima';
exception when raise_exception then
  if sqlerrm like 'GAGAL%' then raise; end if;
  raise notice 'OK  Penambahan produk nonaktif ditolak';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.simpan_bon_karyawan('2026-10-31', '00000000-0000-0000-0000-0000000000b1',
    jsonb_build_array(jsonb_build_object('produk_id', (select id from public.produk where kode = 'DSP'), 'penambahan', 5)));
  raise exception 'GAGAL: penambahan hari Sabtu diterima';
exception when raise_exception then
  if sqlerrm like 'GAGAL%' then raise; end if;
  raise notice 'OK  Penambahan hari Sabtu ditolak';
end $$;

-- Hapus penambahan: 3 → sisa 3 − 3 = 0 (boleh); lalu 5 → −5 (ditolak).
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select public.hapus_penambahan((select m.id from stok_mutasi m join produk p on p.id = m.produk_id
  where m.tanggal = '2026-11-02' and p.kode = 'DSP' and m.jenis = 'penambahan' and m.qty = 3
    and m.karyawan_id = '00000000-0000-0000-0000-0000000000b1'));
select pg_temp.cek((select (penambahan, sisa) = (5, 0) from v_stok_harian v join produk p on p.id = v.produk_id
                    where v.tanggal = '2026-11-02' and p.kode = 'DSP' and v.karyawan_id = '00000000-0000-0000-0000-0000000000b1'),
  'Hapus penambahan 3 → penambahan 5, sisa 0');
select pg_temp.cek((select count(*) from audit_log where tabel = 'stok_mutasi' and aksi = 'DELETE' and (data_lama ->> 'qty')::int = 3) = 1,
  'Hapus penambahan tercatat di audit (data_lama)');
commit;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.hapus_penambahan((select m.id from public.stok_mutasi m join public.produk p on p.id = m.produk_id
    where m.tanggal = '2026-11-02' and p.kode = 'DSP' and m.jenis = 'penambahan'
      and m.karyawan_id = '00000000-0000-0000-0000-0000000000b1'));
  raise exception 'GAGAL: hapus penambahan yang membuat sisa < 0 diterima';
exception when raise_exception then
  if sqlerrm like 'GAGAL%' then raise; end if;
  raise notice 'OK  Hapus penambahan yang membuat sisa < 0 ditolak';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.hapus_penambahan((select m.id from public.stok_mutasi m join public.produk p on p.id = m.produk_id
    where m.tanggal = '2026-11-02' and p.kode = 'DSP' and m.jenis = 'bon_awal'
      and m.karyawan_id = '00000000-0000-0000-0000-0000000000b2'));
  raise exception 'GAGAL: bon awal terhapus lewat hapus_penambahan';
exception when no_data_found then raise notice 'OK  hapus_penambahan hanya untuk baris penambahan';
end $$;

-- Sisa pembawaan
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.cek(public.simpan_sisa_pembawaan('2026-11-02',
  jsonb_build_array(jsonb_build_object('produk_id', (select id from produk where kode = 'DSP'), 'qty', 7))) = 1,
  'Sisa pembawaan DSP disimpan');
select pg_temp.cek((select sisa_pembawaan from bon_stok_harian b join produk p on p.id = b.produk_id
                    where b.tanggal = '2026-11-02' and p.kode = 'DSP') = 7, 'Sisa pembawaan DSP = 7');
commit;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.simpan_sisa_pembawaan('2026-11-02',
    jsonb_build_array(jsonb_build_object('produk_id', (select id from public.produk where kode = 'LBD'), 'qty', 3)));
  raise exception 'GAGAL: sisa pembawaan produk tanpa bon diterima';
exception when raise_exception then
  if sqlerrm like 'GAGAL%' then raise; end if;
  raise notice 'OK  Sisa pembawaan produk tanpa bon ditolak';
end $$;

-- Motoris: hanya membaca stok miliknya, tidak bisa menulis.
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.cek(not exists (select 1 from v_stok_harian where karyawan_id <> '00000000-0000-0000-0000-0000000000b1')
               and (select count(*) from v_stok_harian where tanggal = '2026-11-02') = 3,
  'Motoris: hanya stok miliknya (DSP, DCK, RTD)');
select pg_temp.cek((select count(*) from bon_stok_harian) = 0, 'Motoris tidak melihat bon_stok_harian');
update stok_mutasi set qty = 999 where jenis = 'bon_awal';
delete from stok_mutasi;
select pg_temp.cek(not exists (select 1 from stok_mutasi where qty = 999)
               and (select count(*) from stok_mutasi where tanggal = '2026-11-02') > 0, 'Motoris tidak bisa ubah/hapus stok');
commit;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
  insert into public.stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty)
  select '00000000-0000-0000-0000-0000000000b1', id, '2026-11-02', 'penambahan', 50 from public.produk where kode = 'DSP';
  raise exception 'GAGAL: motoris bisa insert stok langsung';
exception when insufficient_privilege then raise notice 'OK  Motoris tidak bisa insert stok langsung';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
  perform public.generate_bon_awal('2026-11-03',
    jsonb_build_array(jsonb_build_object('produk_id', (select id from public.produk where kode = 'DSP'), 'qty', 50)),
    array['00000000-0000-0000-0000-0000000000b1']::uuid[]);
  raise exception 'GAGAL: motoris bisa generate bon';
exception when insufficient_privilege then raise notice 'OK  Motoris tidak bisa generate bon';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
  perform public.simpan_bon_karyawan('2026-11-02', '00000000-0000-0000-0000-0000000000b1',
    jsonb_build_array(jsonb_build_object('produk_id', (select id from public.produk where kode = 'DSP'), 'penambahan', 50)));
  raise exception 'GAGAL: motoris bisa menambah bon';
exception when insufficient_privilege then raise notice 'OK  Motoris tidak bisa menambah bon';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
  perform public.hapus_penambahan((select id from public.stok_mutasi where jenis = 'penambahan' limit 1));
  raise exception 'GAGAL: motoris bisa hapus penambahan';
exception when insufficient_privilege then raise notice 'OK  Motoris tidak bisa hapus penambahan';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
  perform public.simpan_sisa_pembawaan('2026-11-02',
    jsonb_build_array(jsonb_build_object('produk_id', (select id from public.produk where kode = 'DSP'), 'qty', 1)));
  raise exception 'GAGAL: motoris bisa simpan sisa pembawaan';
exception when insufficient_privilege then raise notice 'OK  Motoris tidak bisa simpan sisa pembawaan';
end $$;

-- 16. Rekap harian & realisasi KPI (0017)
-- Tanggal "hari ini" dipatok 2026-11-06 (Jumat) agar uji tidak bergantung pada tanggal saat dijalankan
-- (koreksi admin menolak tanggal yang akan datang; wrapper motoris hanya hari ini). Hanya di DB uji.
create or replace function public.hari_ini_jakarta()
returns date language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('uji.hari_ini', true), '')::date, (now() at time zone 'Asia/Jakarta')::date);
$$;
set uji.hari_ini = '2026-11-06';
-- Data: Eka (e1) motoris baru, periode 2–6 Nov 2026, target EC P1 20, EC P2 10, GDP 5, Omset 60, Call 40, Kopi 10, HK 3.
-- Bon Eka 2–4 Nov: DSP 40, LBD 40, KOP 10, DCK 10. Produk N+ = DCK. Fungsi inti dipanggil langsung (superuser) untuk tanggal tetap.
create or replace function pg_temp.data_rekap(p_call int, p_ec_p1 int, p_ec_p2 int, p_items text, p_nplus int default 0)
returns jsonb language sql as $$
  select jsonb_build_object('call', p_call, 'ec_p1', p_ec_p1, 'ec_p2', p_ec_p2, 'nplus', p_nplus,
    'tunai_gonusa', 0, 'transfer', 0, 'biaya', 0,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('produk_id', p.id, 'ec', split_part(x, ':', 2)::int, 'qty', split_part(x, ':', 3)::int))
      from unnest(string_to_array(nullif(p_items, ''), ',')) x
      join public.produk p on p.kode = split_part(x, ':', 1)), '[]'::jsonb));
$$;
create or replace function pg_temp.realisasi(p_karyawan uuid) returns text language sql as $$
  select format('%s/%s/%s/%s/%s/%s/%s/%s', hk_aktual, call, ec_p1, ec_p2, ec_gdp, omset, kopi, status_kpi)
  from public.realisasi_kpi
  where periode_id = '11111111-0000-0000-0000-000000000005' and karyawan_id = p_karyawan;
$$;
-- Jalankan SQL yang harus ditolak dengan pesan sesuai pola.
create or replace function pg_temp.harus_gagal(p_sql text, p_pola text, p_nama text) returns void language plpgsql as $$
declare v_pesan text; v_kode text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_pesan = message_text, v_kode = returned_sqlstate;
  end;
  if v_pesan is null then raise exception 'GAGAL: % (diterima)', p_nama; end if;
  if v_pesan not like p_pola then raise exception 'GAGAL: % — pesan: % (%)', p_nama, v_pesan, v_kode; end if;
  raise notice 'OK  %', p_nama;
end $$;
create or replace function pg_temp.sisa(p_karyawan uuid, p_kode text, p_tanggal date) returns integer language sql as $$
  select v.sisa from public.v_stok_harian v join public.produk p on p.id = v.produk_id
  where v.karyawan_id = p_karyawan and p.kode = p_kode and v.tanggal = p_tanggal;
$$;

insert into auth.users (id, email, raw_app_meta_data) values
 ('00000000-0000-0000-0000-0000000000e1', 'eka@cws.test', '{"role":"motoris","nama":"Eka","id_karyawan":"KRY005"}');
update produk set is_active = true where kode = 'KOP';
insert into setting_umum (id, produk_nplus_id) select 1, id from produk where kode = 'DCK'
on conflict (id) do update set produk_nplus_id = excluded.produk_nplus_id;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into periode_kpi (id, bulan, tahun, tgl_mulai, tgl_selesai)
values ('11111111-0000-0000-0000-000000000005', 11, 2026, '2026-11-02', '2026-11-06');
insert into target_kpi (periode_id, karyawan_id, ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk)
values ('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1', 20, 10, 5, 60, 40, 10, 3);
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') = '0/0/0/0/0/0/0/lolos'
                or pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') = '0/0/0/0/0/0/0/gugur',
  'Target baru → baris realisasi dibuat otomatis (HK 0)');
select public.generate_bon_awal(d::date,
  (select jsonb_agg(jsonb_build_object('produk_id', id, 'qty', case when kode in ('DSP', 'LBD') then 40 else 10 end))
   from produk where kode in ('DSP', 'LBD', 'KOP', 'DCK')),
  array['00000000-0000-0000-0000-0000000000e1']::uuid[])
from unnest(array['2026-11-02', '2026-11-03', '2026-11-04']) d;
commit;

-- Contoh PRD: Sen, Sel, Rab → HK 3; Call 121/3 = 40,33 → 40; EC P1 20; EC P2 10; GDP 15/3 = 5; Omset 180/3 = 60 (N+ tidak ikut); Kopi 11 → LOLOS.
select public._simpan_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-02', pg_temp.data_rekap(42, 21, 11, 'DSP:5:30,LBD:3:25,KOP:2:4'));
select public._simpan_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-03', pg_temp.data_rekap(38, 19, 9,  'DSP:6:32,LBD:4:30,KOP:1:3'));
select public._simpan_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-04', pg_temp.data_rekap(41, 20, 10, 'DSP:4:33,LBD:5:30,KOP:2:4', 2));
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') = '3/40/20/10/5/60/11/lolos',
  'Realisasi contoh: HK 3, Call 40, EC P1 20, EC P2 10, GDP 5, Omset 60, Kopi 11, LOLOS');
select pg_temp.cek((select (total_qty_rokok, total_nominal_rokok) = (62, 32 * 23500 + 30 * 37400::bigint)
                    from v_rekap_harian_total where karyawan_id = '00000000-0000-0000-0000-0000000000e1' and tanggal = '2026-11-03'),
  'Nominal rokok Selasa = harga snapshot × QTY (DSP 23.500 berlaku 1 Nov, LBD 37.400)');
select pg_temp.cek(pg_temp.sisa('00000000-0000-0000-0000-0000000000e1', 'DSP', '2026-11-02') = 10
               and pg_temp.sisa('00000000-0000-0000-0000-0000000000e1', 'DCK', '2026-11-04') = 8
               and (select nplus_produk_id from rekap_harian where karyawan_id = '00000000-0000-0000-0000-0000000000e1' and tanggal = '2026-11-04')
                   = (select id from produk where kode = 'DCK'),
  'Stok terpotong: DSP Senin 40 − 30 = 10; N+ memotong DCK Rabu 10 − 2 = 8; produk N+ disalin ke rekap');

-- Edit di hari yang sama: mutasi lama diganti, tidak dobel.
select public._simpan_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-02', pg_temp.data_rekap(42, 21, 11, 'DSP:5:35,LBD:3:25,KOP:2:4'));
select pg_temp.cek(pg_temp.sisa('00000000-0000-0000-0000-0000000000e1', 'DSP', '2026-11-02') = 5
               and (select count(*) from stok_mutasi where karyawan_id = '00000000-0000-0000-0000-0000000000e1'
                    and tanggal = '2026-11-02' and jenis = 'terjual') = 3,
  'Edit rekap: DSP 35 → sisa 5, mutasi terjual tetap 3 baris');
select public._simpan_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-02', pg_temp.data_rekap(42, 21, 11, 'DSP:5:30,LBD:3:25,KOP:2:4'));
select pg_temp.cek(pg_temp.sisa('00000000-0000-0000-0000-0000000000e1', 'DSP', '2026-11-02') = 10
               and pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') = '3/40/20/10/5/60/11/lolos',
  'Edit kembali: sisa DSP 10, realisasi kembali LOLOS');

-- Validasi rekap
select pg_temp.harus_gagal($$select public._simpan_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-02', pg_temp.data_rekap(0, 0, 0, ''))$$,
  '%Call minimal 1%', 'Call 0 ditolak');
select pg_temp.harus_gagal($$select public._simpan_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-02', pg_temp.data_rekap(42, 21, 11, 'DSP:5:3'))$$,
  '%EC (5) tidak boleh melebihi QTY (3)%', 'EC > QTY ditolak');
select pg_temp.harus_gagal($$select public._simpan_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-04', pg_temp.data_rekap(41, 20, 10, 'DSP:4:41', 2))$$,
  'D SUPER: QTY (41) melebihi stok (tersedia 40)%', 'QTY > sisa ditolak');
select pg_temp.harus_gagal($$select public._simpan_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-04', pg_temp.data_rekap(41, 20, 10, 'DSP:4:33', 11))$$,
  'D COKLAT: QTY + N+ (11) melebihi stok (tersedia 10)%', 'N+ > sisa ditolak');
select pg_temp.harus_gagal($$select public._simpan_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-05', pg_temp.data_rekap(10, 1, 0, 'DSP:1:1'))$$,
  'Belum ada bon untuk D SUPER, hubungi admin', 'QTY tanpa bon ditolak');
select pg_temp.harus_gagal($$select public._simpan_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-07', pg_temp.data_rekap(10, 1, 0, ''))$$,
  '%Sabtu/Minggu%', 'Rekap hari Sabtu ditolak');
select pg_temp.harus_gagal($$select public._simpan_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-02', pg_temp.data_rekap(42, 21, 11, 'DSP:5:30,DSP:1:1'))$$,
  '%lebih dari sekali%', 'Produk dobel ditolak');
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') = '3/40/20/10/5/60/11/lolos'
               and pg_temp.sisa('00000000-0000-0000-0000-0000000000e1', 'DSP', '2026-11-04') = 7,
  'Rekap yang ditolak tidak mengubah stok & realisasi');

-- Pembulatan setengah ke atas: Cici tanpa target, Call 40 + 41 dalam 2 HK = 40,5 → 41.
select public._simpan_rekap('00000000-0000-0000-0000-0000000000b2', '2026-11-02', pg_temp.data_rekap(40, 0, 0, ''));
select public._simpan_rekap('00000000-0000-0000-0000-0000000000b2', '2026-11-03', pg_temp.data_rekap(41, 0, 0, ''));
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000b2') = '2/41/0/0/0/0/0/target_tidak_ada',
  'Call 81/2 = 40,5 → 41; tanpa target → target_tidak_ada');

-- Ubah target → status berubah (trigger target_kpi).
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
update target_kpi set hk = 5 where periode_id = '11111111-0000-0000-0000-000000000005' and karyawan_id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') like '%/gugur', 'Target HK 5, HK aktual 3 → GUGUR');
update target_kpi set hk = 3, kopi = 0 where periode_id = '11111111-0000-0000-0000-000000000005' and karyawan_id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') like '%/target_tidak_ada', 'Target Kopi 0 → target_tidak_ada');
update target_kpi set kopi = 10 where periode_id = '11111111-0000-0000-0000-000000000005' and karyawan_id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') = '3/40/20/10/5/60/11/lolos', 'Target dipulihkan → LOLOS');
commit;

-- Koreksi admin: alasan wajib, tercatat di audit; tanggal lampau boleh, masa depan tidak.
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.harus_gagal($$select public.koreksi_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-03', pg_temp.data_rekap(39, 19, 9, 'DSP:6:32,LBD:4:30,KOP:1:3'), ' ')$$,
  'Alasan wajib diisi%', 'Koreksi tanpa alasan ditolak');
select public.koreksi_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-03', pg_temp.data_rekap(39, 19, 9, 'DSP:6:32,LBD:4:30,KOP:1:3'), 'Salah ketik Call uji');
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') like '3/41/%', 'Koreksi Call 38 → 39: (42+39+41)/3 = 40,67 → 41');
select pg_temp.cek((select count(*) from audit_log where tabel = 'rekap_harian' and aksi = 'UPDATE' and alasan = 'Salah ketik Call uji') = 1,
  'Koreksi rekap tercatat di audit dengan alasan');
select public.koreksi_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-03', pg_temp.data_rekap(38, 19, 9, 'DSP:6:32,LBD:4:30,KOP:1:3'), 'Kembalikan uji');
select pg_temp.harus_gagal($$select public.koreksi_rekap('00000000-0000-0000-0000-0000000000e1', '2099-01-05', pg_temp.data_rekap(10, 0, 0, ''), 'Masa depan')$$,
  '%akan datang%', 'Koreksi tanggal masa depan ditolak');
-- Hapus rekap Rabu: soft delete, stok kembali, HK turun; lalu ditambah lagi sebagai rekap terlewat.
select public.hapus_rekap((select id from rekap_harian where karyawan_id = '00000000-0000-0000-0000-0000000000e1' and tanggal = '2026-11-04'), 'Salah orang uji');
select pg_temp.cek(pg_temp.sisa('00000000-0000-0000-0000-0000000000e1', 'DSP', '2026-11-04') = 40
               and pg_temp.sisa('00000000-0000-0000-0000-0000000000e1', 'DCK', '2026-11-04') = 10
               and pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') like '2/%'
               and (select count(*) from rekap_harian where karyawan_id = '00000000-0000-0000-0000-0000000000e1'
                    and tanggal = '2026-11-04' and dihapus_pada is not null) = 1
               and not exists (select 1 from v_rekap_harian_total where karyawan_id = '00000000-0000-0000-0000-0000000000e1' and tanggal = '2026-11-04'),
  'Hapus rekap: soft delete, stok DSP & DCK kembali, HK aktual 2');
select pg_temp.cek((select count(*) from audit_log where tabel = 'rekap_harian' and alasan = 'Salah orang uji') = 1, 'Hapus rekap tercatat di audit');
select public.koreksi_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-04', pg_temp.data_rekap(41, 20, 10, 'DSP:4:33,LBD:5:30,KOP:2:4', 2), 'Rekap terlewat uji');
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') = '3/40/20/10/5/60/11/lolos', 'Tambah rekap terlewat → kembali LOLOS');
commit;

-- Override: dilewati hitung ulang; batalkan → dihitung ulang.
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.harus_gagal($$select public.override_realisasi('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1', '{"call":30}', '')$$,
  'Alasan wajib diisi%', 'Override tanpa alasan ditolak');
select pg_temp.cek(public.override_realisasi('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1',
  '{"ec_p1":20,"ec_p2":10,"ec_gdp":5,"omset":60,"call":30,"kopi":11,"hk_aktual":3}', 'Override uji') = 'gugur',
  'Override Call 30 → status dihitung GUGUR');
select public.hitung_ulang_realisasi('11111111-0000-0000-0000-000000000005');
select public.koreksi_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-03', pg_temp.data_rekap(38, 19, 9, 'DSP:6:32,LBD:4:30,KOP:1:3'), 'Simpan ulang uji');
select pg_temp.cek((select (is_override, call) = (true, 30) from realisasi_kpi
                    where periode_id = '11111111-0000-0000-0000-000000000005' and karyawan_id = '00000000-0000-0000-0000-0000000000e1'),
  'Baris override tidak ditimpa hitung ulang maupun simpan rekap');
select pg_temp.cek((select count(*) from audit_log where tabel = 'realisasi_kpi' and alasan = 'Override uji') = 1, 'Override tercatat di audit');
select public.batalkan_override('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1', 'Batal override uji');
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') = '3/40/20/10/5/60/11/lolos', 'Batalkan override → dihitung ulang, LOLOS');
commit;

-- Motoris: tidak bisa menulis rekap orang lain / tanggal lain / langsung ke tabel.
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.harus_gagal($$select public._simpan_rekap('00000000-0000-0000-0000-0000000000b1', '2026-11-02', pg_temp.data_rekap(10, 0, 0, ''))$$,
  'permission denied%', 'Motoris tidak bisa memanggil fungsi inti (karyawan/tanggal bebas)');
select pg_temp.harus_gagal($$select public.koreksi_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-05', pg_temp.data_rekap(10, 0, 0, ''), 'Coba-coba')$$,
  'Akses ditolak', 'Motoris tidak bisa koreksi/tambah rekap tanggal lain');
select pg_temp.harus_gagal($$select public.hapus_rekap((select id from public.rekap_harian limit 1), 'Coba-coba')$$,
  'Akses ditolak', 'Motoris tidak bisa hapus rekap');
select pg_temp.harus_gagal($$insert into public.rekap_harian (karyawan_id, tanggal, call) values ('00000000-0000-0000-0000-0000000000e1', '2026-11-05', 10)$$,
  '%row-level security%', 'Motoris tidak bisa insert rekap langsung');
select pg_temp.harus_gagal($$select public.override_realisasi('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1', '{"call":99}', 'Coba-coba')$$,
  'Akses ditolak', 'Motoris tidak bisa override');
select pg_temp.harus_gagal($$select public.hitung_ulang_realisasi('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000b2')$$,
  'Akses ditolak', 'Motoris tidak bisa hitung ulang realisasi orang lain');
select pg_temp.cek(public.hitung_ulang_realisasi('11111111-0000-0000-0000-000000000005') = 1, 'Motoris boleh hitung ulang realisasi dirinya');
update rekap_harian set call = 99;
select pg_temp.cek(not exists (select 1 from rekap_harian where call = 99)
               and not exists (select 1 from rekap_harian where karyawan_id <> '00000000-0000-0000-0000-0000000000e1')
               and (select count(*) from realisasi_kpi) = 1,
  'Motoris hanya melihat rekap & realisasi miliknya, tidak bisa mengubah');
commit;
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.harus_gagal($$select public.simpan_rekap_harian(pg_temp.data_rekap(10, 0, 0, ''))$$,
  'Akses ditolak', 'Admin tidak bisa memakai wrapper motoris');
commit;

-- Wrapper motoris memakai tanggal hari ini (2026-11-06) untuk dirinya sendiri.
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.harus_gagal($$select public.simpan_rekap_harian(pg_temp.data_rekap(10, 1, 0, 'DSP:1:2'))$$,
  'Belum ada bon untuk D SUPER%', 'Wrapper motoris: tanggal = hari ini (tanpa bon hari ini → QTY ditolak)');
select pg_temp.harus_gagal($$select public.simpan_rekap_harian(pg_temp.data_rekap(0, 0, 0, ''))$$,
  'Call minimal 1', 'Wrapper motoris: Call 0 ditolak');
select public.simpan_rekap_harian(pg_temp.data_rekap(12, 3, 1, ''));
select pg_temp.cek((select call from rekap_harian where tanggal = '2026-11-06') = 12,
  'Wrapper motoris: rekap tanpa QTY hari ini tersimpan atas nama dirinya');
select pg_temp.harus_gagal($$select public.koreksi_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-05', pg_temp.data_rekap(10, 0, 0, ''), 'Coba-coba')$$,
  'Akses ditolak', 'Motoris tidak bisa memakai koreksi admin');
select pg_temp.harus_gagal($$select public.hitung_ulang_realisasi('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000b1')$$,
  'Akses ditolak', 'Motoris tidak bisa menghitung ulang realisasi orang lain');
commit;
-- Bersihkan rekap uji tanggal 6 agar uji berikutnya tidak berubah.
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select public.hapus_rekap((select id from public.rekap_harian where karyawan_id = '00000000-0000-0000-0000-0000000000e1' and tanggal = '2026-11-06' and dihapus_pada is null), 'Bersihkan uji');
commit;

-- Periode ditutup: rekap, bon, target, realisasi, dan hitung ulang ditolak; boleh dibuka kembali.
update periode_kpi set status = 'ditutup' where id = '11111111-0000-0000-0000-000000000005';
select pg_temp.harus_gagal($$select public._simpan_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-02', pg_temp.data_rekap(43, 21, 11, 'DSP:5:30'))$$,
  'Periode November 2026 sudah ditutup%', 'Rekap di periode ditutup ditolak');
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.harus_gagal($$select public.hapus_rekap((select id from public.rekap_harian where karyawan_id = '00000000-0000-0000-0000-0000000000e1' and tanggal = '2026-11-02'), 'Uji tutup')$$,
  '%sudah ditutup%', 'Hapus rekap di periode ditutup ditolak');
select pg_temp.harus_gagal($$select public.generate_bon_awal('2026-11-05', jsonb_build_array(jsonb_build_object('produk_id', (select id from public.produk where kode = 'RTD'), 'qty', 5)), array['00000000-0000-0000-0000-0000000000e1']::uuid[])$$,
  '%sudah ditutup%', 'Generate bon di periode ditutup ditolak');
select pg_temp.harus_gagal($$select public.simpan_sisa_pembawaan('2026-11-02', jsonb_build_array(jsonb_build_object('produk_id', (select id from public.produk where kode = 'DSP'), 'qty', 1)))$$,
  '%sudah ditutup%', 'Sisa pembawaan di periode ditutup ditolak');
select pg_temp.harus_gagal($$update public.target_kpi set call = 41 where periode_id = '11111111-0000-0000-0000-000000000005'$$,
  '%sudah ditutup%', 'Ubah target di periode ditutup ditolak');
select pg_temp.harus_gagal($$select public.hitung_ulang_realisasi('11111111-0000-0000-0000-000000000005')$$,
  '%sudah ditutup%', 'Hitung ulang di periode ditutup ditolak');
select pg_temp.harus_gagal($$select public.override_realisasi('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1', '{"call":30}', 'Uji tutup')$$,
  '%sudah ditutup%', 'Override di periode ditutup ditolak');
update periode_kpi set status = 'nonaktif' where id = '11111111-0000-0000-0000-000000000005';
select pg_temp.cek(public.hitung_ulang_realisasi('11111111-0000-0000-0000-000000000005') >= 1, 'Periode dibuka kembali → hitung ulang boleh');
commit;

-- Ubah tanggal periode → realisasi dihitung ulang (Rabu keluar dari periode).
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
update periode_kpi set tgl_selesai = '2026-11-03' where id = '11111111-0000-0000-0000-000000000005';
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') like '2/40/20/10/%', 'Periode 2–3 Nov → HK 2, Call 80/2 = 40');
update periode_kpi set tgl_selesai = '2026-11-06' where id = '11111111-0000-0000-0000-000000000005';
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') = '3/40/20/10/5/60/11/lolos', 'Periode dikembalikan → HK 3, LOLOS');
commit;

-- 17. Achievement & tren dashboard (0018)
-- Lanjut dari data bagian 16: Eka (e1) 2–4 Nov → total Call 121, EC P1 60, EC P2 30, GDP 15, Omset 180, Kopi 11, HK 3.
-- Format: target/realisasi/persen/kekurangan/kebutuhan_per_hari/sisa_hk/badge (null ditulis "null").
create or replace function pg_temp.ach(p_karyawan uuid, p_kpi text) returns text language sql as $$
  select format('%s/%s/%s/%s/%s/%s/%s', target, realisasi, coalesce(persen::text, 'null'), kekurangan,
                coalesce(kebutuhan_per_hari::text, 'null'), sisa_hk, badge)
  from public.achievement_periode('11111111-0000-0000-0000-000000000005', p_karyawan)
  where kpi::text = p_kpi;
$$;
create or replace function pg_temp.ach_semua(p_karyawan uuid) returns text language sql as $$
  select string_agg(kpi::text || '=' || pg_temp.ach(p_karyawan, kpi::text), ' ' order by urutan)
  from public.achievement_periode('11111111-0000-0000-0000-000000000005', p_karyawan);
$$;
create or replace function pg_temp.ach_keseluruhan(p_karyawan uuid) returns text language sql as $$
  select distinct badge_keseluruhan
  from public.achievement_periode('11111111-0000-0000-0000-000000000005', p_karyawan);
$$;

select pg_temp.cek((select (total_call, total_ec_p1, total_ec_p2, total_ec_gdp, total_omset) = (121, 60, 30, 15, 180)
                    from realisasi_kpi
                    where periode_id = '11111111-0000-0000-0000-000000000005' and karyawan_id = '00000000-0000-0000-0000-0000000000e1'),
  'Total sebenarnya tersimpan: Call 121, EC P1 60, EC P2 30, GDP 15, Omset 180');

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
-- Target HK 5, HK aktual 3 → sisa HK 2.
update target_kpi set hk = 5 where periode_id = '11111111-0000-0000-0000-000000000005' and karyawan_id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.cek(pg_temp.ach_semua('00000000-0000-0000-0000-0000000000e1') =
    'ec_p1=20/20/100/0/20/2/tercapai ec_p2=10/10/100/0/10/2/tercapai ec_gdp=5/5/100/0/5/2/tercapai '
    'omset=60/60/100/0/60/2/tercapai call=40/40/100/0/40/2/tercapai kopi=10/11/110/0/null/2/over hk=5/3/60/2/null/2/jauh',
  'Contoh: sisa HK 2; Call ceil((200−121)/2) = 40 tercapai; EC P1 (100−60)/2 = 20; Omset (300−180)/2 = 60; Kopi over; HK 60% jauh kurang 2');
select pg_temp.cek(pg_temp.ach_keseluruhan('00000000-0000-0000-0000-0000000000e1') = 'jauh', 'Badge keseluruhan = terburuk (jauh)');

-- Override Call 39 × 3 HK → total 117; 39 vs 40 bukan tercapai.
select public.override_realisasi('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1',
  '{"ec_p1":20,"ec_p2":10,"ec_gdp":5,"omset":60,"call":39,"kopi":11,"hk_aktual":3}', 'Uji achievement');
select pg_temp.cek((select total_call from realisasi_kpi
                    where periode_id = '11111111-0000-0000-0000-000000000005' and karyawan_id = '00000000-0000-0000-0000-0000000000e1') = 117,
  'Override: total = nilai × HK aktual (39 × 3 = 117)');
select pg_temp.cek(pg_temp.ach('00000000-0000-0000-0000-0000000000e1', 'call') = '40/39/97/1/42/2/hampir',
  'Realisasi 39 vs target 40 → hampir (persen 97 dibulatkan ke bawah), kebutuhan ceil((200−117)/2) = 42');

-- Sisa HK 0 & belum tercapai → waktu_habis; yang tercapai tetap tercapai.
update target_kpi set hk = 3 where periode_id = '11111111-0000-0000-0000-000000000005' and karyawan_id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.cek(pg_temp.ach('00000000-0000-0000-0000-0000000000e1', 'call') = '40/39/97/1/0/0/waktu_habis'
               and pg_temp.ach('00000000-0000-0000-0000-0000000000e1', 'ec_p1') = '20/20/100/0/0/0/tercapai'
               and pg_temp.ach('00000000-0000-0000-0000-0000000000e1', 'hk') = '3/3/100/0/null/0/tercapai'
               and pg_temp.ach_keseluruhan('00000000-0000-0000-0000-0000000000e1') = 'waktu_habis',
  'Sisa HK 0: Call 39/40 → waktu_habis (kebutuhan 0); EC P1 & HK tetap tercapai');
select public.batalkan_override('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1', 'Selesai uji achievement');
select pg_temp.cek(pg_temp.ach('00000000-0000-0000-0000-0000000000e1', 'call') = '40/40/100/0/0/0/tercapai'
               and (select total_call from realisasi_kpi
                    where periode_id = '11111111-0000-0000-0000-000000000005' and karyawan_id = '00000000-0000-0000-0000-0000000000e1') = 121,
  'Batalkan override → total kembali dari rekap (121)');

-- Target 0 → tanpa_target, persen null.
update target_kpi set ec_gdp = 0 where periode_id = '11111111-0000-0000-0000-000000000005' and karyawan_id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.cek(pg_temp.ach('00000000-0000-0000-0000-0000000000e1', 'ec_gdp') = '0/5/null/0/0/0/tanpa_target',
  'Target EC GDP 0 → tanpa_target, persen null');
update target_kpi set ec_gdp = 5 where periode_id = '11111111-0000-0000-0000-000000000005' and karyawan_id = '00000000-0000-0000-0000-0000000000e1';

-- Motoris punya target tapi belum rekap → tetap muncul, realisasi 0; paling tertinggal di urutan pertama.
insert into target_kpi (periode_id, karyawan_id, ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk)
values ('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000b1', 20, 10, 5, 60, 40, 10, 5);
select pg_temp.cek(pg_temp.ach('00000000-0000-0000-0000-0000000000b1', 'call') = '40/0/0/40/40/5/jauh'
               and (select bool_and(not ada_rekap and ada_target)
                    from public.achievement_periode('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000b1')),
  'Budi: target ada, belum rekap → realisasi 0, kebutuhan Call 200/5 = 40, ada_rekap false');
select pg_temp.cek((select count(*) from public.achievement_periode('11111111-0000-0000-0000-000000000005')) = 21
               and (select karyawan_id from public.achievement_periode('11111111-0000-0000-0000-000000000005') limit 1)
                   = '00000000-0000-0000-0000-0000000000b1'
               and (select karyawan_id from public.achievement_periode('11111111-0000-0000-0000-000000000005') offset 20 limit 1)
                   = '00000000-0000-0000-0000-0000000000b2'
               and pg_temp.ach_keseluruhan('00000000-0000-0000-0000-0000000000b2') = 'tanpa_target',
  'Admin: 3 motoris × 7 KPI; urut paling tertinggal (Budi) → tanpa target (Cici) terakhir');

-- Tren harian: 2–6 Nov (hari ini 6 Nov), jumlah semua motoris; hari tanpa rekap = 0.
select pg_temp.cek((select count(*) from public.tren_harian_periode('11111111-0000-0000-0000-000000000005')) = 5
               and (select (call, ec_p1, omset) = (82, 21, 55) from public.tren_harian_periode('11111111-0000-0000-0000-000000000005')
                    where tanggal = '2026-11-02')
               and (select call from public.tren_harian_periode('11111111-0000-0000-0000-000000000005') where tanggal = '2026-11-03') = 79
               and (select call from public.tren_harian_periode('11111111-0000-0000-0000-000000000005') where tanggal = '2026-11-06') = 0,
  'Tren: 5 hari kerja; 2 Nov Call 42 + 40 = 82, EC P1 21, Omset 55; 3 Nov Call 79; 6 Nov (rekap dihapus) 0');
-- 0032: EC P2 & EC GDP ikut (EC GDP = Σ EC item produk ber-peran gdp, sama dengan realisasi).
select pg_temp.cek((select (ec_p2, ec_gdp) = (11, 5) from public.tren_harian_periode('11111111-0000-0000-0000-000000000005') where tanggal = '2026-11-02')
               and (select (ec_p2, ec_gdp) = (9, 6) from public.tren_harian_periode('11111111-0000-0000-0000-000000000005') where tanggal = '2026-11-03')
               and (select (ec_p2, ec_gdp) = (0, 0) from public.tren_harian_periode('11111111-0000-0000-0000-000000000005') where tanggal = '2026-11-06'),
  'Tren (0032): 2 Nov EC P2 11 + 0 = 11, EC GDP 5; 3 Nov EC P2 9, EC GDP 6; 6 Nov 0');
commit;

-- Baris realisasi belum ada sama sekali → tetap muncul dari target.
delete from realisasi_kpi where periode_id = '11111111-0000-0000-0000-000000000005' and karyawan_id = '00000000-0000-0000-0000-0000000000b1';
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.cek(pg_temp.ach('00000000-0000-0000-0000-0000000000b1', 'hk') = '5/0/0/5/null/5/jauh',
  'Tanpa baris realisasi: Budi tetap muncul (HK 0/5, kurang 5)');
commit;

-- Motoris: hanya achievement dirinya; tren ditolak.
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.harus_gagal($$select * from public.achievement_periode('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000b1')$$,
  'Akses ditolak', 'Motoris tidak bisa melihat achievement orang lain');
select pg_temp.cek((select count(*) = 7 and bool_and(karyawan_id = '00000000-0000-0000-0000-0000000000e1')
                    from public.achievement_periode('11111111-0000-0000-0000-000000000005')),
  'Motoris tanpa parameter karyawan → hanya 7 baris miliknya');
select pg_temp.harus_gagal($$select * from public.tren_harian_periode('11111111-0000-0000-0000-000000000005')$$,
  'Akses ditolak', 'Motoris tidak bisa melihat tren semua motoris');
commit;

-- Kembalikan data seperti akhir bagian 16.
update target_kpi set dihapus_pada = now()
where periode_id = '11111111-0000-0000-0000-000000000005' and karyawan_id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') = '3/40/20/10/5/60/11/lolos'
               and not exists (select 1 from realisasi_kpi where karyawan_id = '00000000-0000-0000-0000-0000000000b1'
                               and periode_id = '11111111-0000-0000-0000-000000000005'),
  'Data kembali: Eka LOLOS, target & realisasi Budi di periode Nov tidak aktif');

-- 18. Setting: parameter gaji, aturan insentif, setting umum (0019)
-- Data: parameter awal (berlaku mulai slip Januari 2025) dipakai slip Sep & Okt 2026 (bagian 4). Hari ini 6 Nov 2026.
create or replace function pg_temp.slip(p jsonb) returns text language sql as $$
  select format('%s/%s/%s/%s/%s/%s/%s/%s/%s', p ->> 'gaji_pokok', p ->> 'uang_bensin', p ->> 'uang_makan', p ->> 'tunjangan_tetap',
                p ->> 'bpjs_tk', p ->> 'bpjs_kes', p ->> 'jaminan', p ->> 'biaya_transfer', p ->> 'diterima');
$$;
-- 'kpi:nominal:y/n,...' → jsonb aturan insentif.
create or replace function pg_temp.aturan(p text) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('kpi', split_part(x, ':', 1), 'nominal', split_part(x, ':', 2)::numeric,
                                      'is_penentu', split_part(x, ':', 3) = 'y'))
  from unnest(string_to_array(p, ',')) x;
$$;
create or replace function pg_temp.nilai_gaji(p_dasar bigint, p_tk numeric, p_kes numeric) returns jsonb language sql as $$
  select jsonb_build_object('gaji_pokok_harian', 82500, 'uang_bensin_harian', 25000, 'uang_makan_harian', 22500,
    'tunjangan_tetap', 350000, 'dasar_upah_bpjs', p_dasar, 'persen_bpjs_tk', p_tk, 'persen_bpjs_kes', p_kes,
    'jaminan', 100000, 'biaya_transfer_non_bca', 6500);
$$;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
-- Pratinjau slip: contoh PRD HK 20.
select pg_temp.cek(pg_temp.slip(public.pratinjau_slip(public.parameter_gaji_untuk_bulan(11, 2026), 20, false))
                   = '1650000/500000/450000/350000/71081/23694/100000/6500/2748725',
  'Pratinjau HK 20 non-BCA: 1.650.000 / 500.000 / 450.000; BPJS TK 71.081, Kes 23.694; transfer 6.500; diterima 2.748.725');
select pg_temp.cek(pg_temp.slip(public.pratinjau_slip(public.parameter_gaji_untuk_bulan(11, 2026), 20, true))
                   = '1650000/500000/450000/350000/71081/23694/100000/0/2755225',
  'Pratinjau HK 20 BCA: tanpa biaya transfer, diterima 2.755.225 (= slip seed)');
select pg_temp.cek(pg_temp.slip(public.pratinjau_slip_nilai(pg_temp.nilai_gaji(2369380, 3, 1), 20, false))
                   = pg_temp.slip(public.pratinjau_slip(public.parameter_gaji_untuk_bulan(11, 2026), 20, false)),
  'Pratinjau nilai form = pratinjau baris tersimpan (rumus sama)');
-- BPJS setengah ke atas: 1% × 250 = 2,5 → 3; 0,99% × 250 = 2,475 → 2; 0,5% × 300 = 1,5 → 2.
select pg_temp.cek((public.pratinjau_slip_nilai(pg_temp.nilai_gaji(250, 1, 0.99), 0, true) ->> 'bpjs_tk') = '3'
               and (public.pratinjau_slip_nilai(pg_temp.nilai_gaji(250, 1, 0.99), 0, true) ->> 'bpjs_kes') = '2'
               and (public.pratinjau_slip_nilai(pg_temp.nilai_gaji(300, 0.5, 0), 0, true) ->> 'bpjs_tk') = '2',
  'BPJS dibulatkan setengah ke atas (2,5 → 3; 2,475 → 2; 1,5 → 2)');
select pg_temp.harus_gagal($$select public.pratinjau_slip_nilai(pg_temp.nilai_gaji(250, 1.005, 1), 20, true)$$,
  '% BPJS Ketenagakerjaan harus 0–100, maksimal 2 desimal', 'Persen 3 desimal ditolak');
select pg_temp.harus_gagal($$select public.pratinjau_slip_nilai(pg_temp.nilai_gaji(250, 101, 1), 20, true)$$,
  '% BPJS Ketenagakerjaan harus 0–100%', 'Persen > 100 ditolak');
select pg_temp.harus_gagal($$select public.pratinjau_slip_nilai(pg_temp.nilai_gaji(250, 1, 1) || '{"jaminan": 100.5}', 20, true)$$,
  'Jaminan harus bilangan bulat ≥ 0', 'Rupiah desimal ditolak');
select pg_temp.harus_gagal($$select public.pratinjau_slip(public.parameter_gaji_untuk_bulan(11, 2026), 32, true)$$,
  'HK aktual harus bilangan bulat 0–31', 'HK aktual 32 ditolak');

-- Parameter yang dipakai slip terkunci; parameter baru tidak boleh berlaku mundur ke bulan yang sudah punya slip.
select pg_temp.harus_gagal($$update public.parameter_gaji set jaminan = 1 where berlaku_mulai = '2025-01-01'$$,
  'Sudah dipakai slip, buat baris baru', 'Ubah parameter yang dipakai slip ditolak');
select pg_temp.harus_gagal($$delete from public.parameter_gaji where berlaku_mulai = '2025-01-01'$$,
  'Sudah dipakai slip, buat baris baru', 'Hapus parameter yang dipakai slip ditolak');
select pg_temp.harus_gagal($$insert into public.parameter_gaji (berlaku_mulai, gaji_pokok_harian, uang_bensin_harian, uang_makan_harian,
    tunjangan_tetap, dasar_upah_bpjs, persen_bpjs_tk, persen_bpjs_kes, jaminan, biaya_transfer_non_bca)
  values ('2026-10-01', 90000, 25000, 22500, 350000, 2369380, 3, 1, 100000, 6500)$$,
  '%hanya boleh berlaku mulai slip November 2026 atau sesudahnya%', 'Parameter berlaku mundur ke bulan yang sudah punya slip ditolak');
insert into parameter_gaji (id, berlaku_mulai, gaji_pokok_harian, uang_bensin_harian, uang_makan_harian,
  tunjangan_tetap, dasar_upah_bpjs, persen_bpjs_tk, persen_bpjs_kes, jaminan, biaya_transfer_non_bca)
values ('55555555-0000-0000-0000-000000000001', '2026-12-01', 90000, 25000, 22500, 350000, 2369380, 3, 1, 100000, 6500);
select pg_temp.cek((select (jumlah_slip, berlaku_slip_ini, bulan, tahun) = (2, true, 1, 2025) from v_parameter_gaji where berlaku_mulai = '2025-01-01')
               and (select (jumlah_slip, berlaku_slip_ini, bulan, tahun) = (0, false, 12, 2026) from v_parameter_gaji
                    where id = '55555555-0000-0000-0000-000000000001'),
  'v_parameter_gaji: baris lama dipakai 2 slip & berlaku slip November; baris "mulai slip Desember 2026" belum berlaku');
select pg_temp.cek(public.parameter_gaji_untuk_bulan(12, 2026) = '55555555-0000-0000-0000-000000000001'
               and public.parameter_gaji_untuk_bulan(11, 2026) <> '55555555-0000-0000-0000-000000000001',
  'Slip Desember 2026 memakai baris baru, slip November masih baris lama');
update parameter_gaji set gaji_pokok_harian = 85000 where id = '55555555-0000-0000-0000-000000000001';
select pg_temp.cek((public.pratinjau_slip('55555555-0000-0000-0000-000000000001', 20, true) ->> 'gaji_pokok') = '1700000',
  'Baris belum dipakai slip boleh diubah (85.000 × 20 = 1.700.000)');
delete from parameter_gaji where id = '55555555-0000-0000-0000-000000000001';
select pg_temp.cek((select count(*) from audit_log where tabel = 'parameter_gaji'
                    and record_id = '55555555-0000-0000-0000-000000000001') = 3,
  'Tambah, ubah, hapus parameter gaji tercatat di audit');
commit;

-- Aturan insentif: validasi, aturan periode menimpa default, hitung ulang tidak otomatis (keputusan No. 24e).
update target_kpi set ec_p1 = 21 where periode_id = '11111111-0000-0000-0000-000000000005' and karyawan_id = '00000000-0000-0000-0000-0000000000e1';
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.harus_gagal($$select public.simpan_aturan_insentif(null, pg_temp.aturan('ec_p1:150000:n,ec_p2:100000:n,ec_gdp:100000:n,omset:150000:n,call:0:n,kopi:0:n,hk:0:n'))$$,
  'Minimal satu KPI penentu lolos', 'Default tanpa KPI penentu ditolak');
select pg_temp.harus_gagal($$select public.simpan_aturan_insentif('11111111-0000-0000-0000-000000000005', pg_temp.aturan('ec_p1:150000:n,ec_p2:100000:n,ec_gdp:100000:n,omset:150000:n,call:0:n,kopi:0:n,hk:0:n'))$$,
  'Minimal satu KPI penentu lolos', 'Aturan periode tanpa KPI penentu ditolak');
select pg_temp.harus_gagal($$select public.simpan_aturan_insentif(null, pg_temp.aturan('ec_p1:150000:n,ec_p2:100000:n,ec_gdp:100000:n,omset:150000:n,call:0:y,kopi:0:y'))$$,
  'Aturan harus berisi 7 KPI%', 'Aturan kurang dari 7 KPI ditolak');
select pg_temp.harus_gagal($$select public.simpan_aturan_insentif(null, pg_temp.aturan('ec_p1:150000:n,ec_p1:100000:n,ec_gdp:100000:n,omset:150000:n,call:0:y,kopi:0:y,hk:0:y'))$$,
  'Aturan harus berisi 7 KPI%', 'KPI dobel ditolak');
select pg_temp.harus_gagal($$select public.simpan_aturan_insentif(null, pg_temp.aturan('ec_p1:150000.5:n,ec_p2:100000:n,ec_gdp:100000:n,omset:150000:n,call:0:y,kopi:0:y,hk:0:y'))$$,
  'Nominal EC P1 harus bilangan bulat ≥ 0', 'Nominal desimal ditolak');
select pg_temp.cek((public.simpan_aturan_insentif(null, pg_temp.aturan('ec_p1:150000:n,ec_p2:100000:n,ec_gdp:100000:n,omset:150000:n,call:0:y,kopi:0:y,hk:0:y'))
                    ->> 'berubah') = 'false',
  'Simpan default tanpa perubahan → tidak ada yang ditulis');

-- Aturan khusus Nov: EC P1 ikut penentu → Eka (EC P1 20 < target 21) GUGUR setelah hitung ulang.
select pg_temp.cek((select r ->> 'penentu_berubah' = 'true'
                           and r -> 'periode_terdampak' @> '[{"id":"11111111-0000-0000-0000-000000000005"}]'
                    from public.simpan_aturan_insentif('11111111-0000-0000-0000-000000000005',
                         pg_temp.aturan('ec_p1:200000:y,ec_p2:100000:n,ec_gdp:100000:n,omset:150000:n,call:0:y,kopi:0:y,hk:0:y')) r),
  'Aturan periode Nov disimpan: penentu berubah, periode Nov perlu dihitung ulang');
select pg_temp.cek((select count(*) from aturan_insentif where periode_id = '11111111-0000-0000-0000-000000000005') = 7
               and (select nominal from aturan_insentif where periode_id is null and kpi = 'ec_p1') = 150000,
  'Aturan periode = 7 baris sendiri; default tidak berubah');
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') like '%/lolos',
  'Perubahan KPI penentu tidak menghitung ulang otomatis (status masih LOLOS)');
select public.hitung_ulang_realisasi('11111111-0000-0000-0000-000000000005');
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') like '%/gugur',
  'Setelah hitung ulang: aturan periode menimpa default → EC P1 20 < 21 → GUGUR');
select pg_temp.cek((select r ->> 'penentu_berubah' = 'true'
                    from public.hapus_aturan_insentif_periode('11111111-0000-0000-0000-000000000005') r),
  'Hapus aturan khusus: penentu berubah');
select pg_temp.cek(not exists (select 1 from aturan_insentif where periode_id = '11111111-0000-0000-0000-000000000005'),
  'Hapus aturan khusus → kembali ke default');
select public.hitung_ulang_realisasi('11111111-0000-0000-0000-000000000005');
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') like '%/lolos', 'Kembali ke default (EC P1 bukan penentu) → LOLOS');
select pg_temp.harus_gagal($$select public.hapus_aturan_insentif_periode('11111111-0000-0000-0000-000000000005')$$,
  'Periode ini belum punya aturan khusus', 'Hapus aturan khusus yang tidak ada ditolak');
select pg_temp.cek((select count(*) from audit_log where tabel = 'aturan_insentif') >= 14, 'Perubahan aturan insentif tercatat di audit');
commit;
update target_kpi set ec_p1 = 20 where periode_id = '11111111-0000-0000-0000-000000000005' and karyawan_id = '00000000-0000-0000-0000-0000000000e1';

-- Ubah default: periode ditutup (Desember) dibekukan dengan aturan lama dan terkunci.
insert into periode_kpi (id, bulan, tahun, tgl_mulai, tgl_selesai, status)
values ('11111111-0000-0000-0000-000000000006', 12, 2026, '2026-12-01', '2026-12-31', 'ditutup');
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.cek((select r ->> 'penentu_berubah' = 'true'
                           and r -> 'periode_terdampak' @> '[{"id":"11111111-0000-0000-0000-000000000005"}]'
                           and not r -> 'periode_terdampak' @> '[{"id":"11111111-0000-0000-0000-000000000006"}]'
                    from public.simpan_aturan_insentif(null,
                         pg_temp.aturan('ec_p1:160000:n,ec_p2:100000:n,ec_gdp:100000:n,omset:150000:n,call:0:y,kopi:0:y,hk:0:n')) r),
  'Ubah default (HK bukan penentu): periode terbuka bertarget terdampak, periode ditutup tidak');
select pg_temp.cek((select count(*) from aturan_insentif where periode_id = '11111111-0000-0000-0000-000000000006') = 7
               and (select (nominal, is_penentu) = (150000::bigint, false) from aturan_insentif
                    where periode_id = '11111111-0000-0000-0000-000000000006' and kpi = 'ec_p1')
               and (select is_penentu from aturan_insentif where periode_id = '11111111-0000-0000-0000-000000000006' and kpi = 'hk'),
  'Periode ditutup dibekukan dengan default lama (EC P1 150.000, HK penentu)');
select pg_temp.harus_gagal($$select public.simpan_aturan_insentif('11111111-0000-0000-0000-000000000006', pg_temp.aturan('ec_p1:1:n,ec_p2:1:n,ec_gdp:1:n,omset:1:n,call:0:y,kopi:0:y,hk:0:y'))$$,
  'Periode Desember 2026 sudah ditutup%', 'Simpan aturan periode ditutup ditolak');
select pg_temp.harus_gagal($$select public.hapus_aturan_insentif_periode('11111111-0000-0000-0000-000000000006')$$,
  'Periode Desember 2026 sudah ditutup%', 'Hapus aturan periode ditutup ditolak');
select pg_temp.harus_gagal($$update public.aturan_insentif set nominal = 1 where periode_id = '11111111-0000-0000-0000-000000000006'$$,
  'Periode Desember 2026 sudah ditutup%', 'Ubah langsung aturan periode ditutup ditolak');
select public.simpan_aturan_insentif(null, pg_temp.aturan('ec_p1:150000:n,ec_p2:100000:n,ec_gdp:100000:n,omset:150000:n,call:0:y,kopi:0:y,hk:0:y'));
select pg_temp.cek((select sum(nominal) from aturan_insentif where periode_id is null) = 500000
               and (select count(*) from aturan_insentif where periode_id = '11111111-0000-0000-0000-000000000006') = 7,
  'Default dipulihkan (maks 500.000); aturan beku periode ditutup tetap 7 baris');
commit;
update periode_kpi set status = 'nonaktif' where id = '11111111-0000-0000-0000-000000000006';
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select public.hapus_aturan_insentif_periode('11111111-0000-0000-0000-000000000006');
delete from periode_kpi where id = '11111111-0000-0000-0000-000000000006';
select public.hitung_ulang_realisasi('11111111-0000-0000-0000-000000000005');
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') = '3/40/20/10/5/60/11/lolos', 'Data kembali: Eka LOLOS');
commit;

-- Setting umum: produk N+ harus aktif.
begin;
update produk set is_active = false where kode = 'RTD';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.harus_gagal($$update public.setting_umum set produk_nplus_id = (select id from public.produk where kode = 'RTD') where id = 1$$,
  'Produk N+ harus produk aktif', 'Produk N+ nonaktif ditolak');
update setting_umum set nama_pgl = 'PGL Uji', produk_nplus_id = null where id = 1;
select pg_temp.cek((select nama_pgl = 'PGL Uji' and produk_nplus_id is null from setting_umum), 'Admin boleh ubah setting umum (tanpa N+)');
rollback;

-- Motoris tidak bisa membaca/menulis setting gaji & aturan insentif, tidak bisa mengubah setting umum.
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.cek((select count(*) from parameter_gaji) = 0 and (select count(*) from v_parameter_gaji) = 0
               and (select count(*) from aturan_insentif) = 0,
  'Motoris: parameter gaji & aturan insentif tertutup');
select pg_temp.harus_gagal($$select public.pratinjau_slip((select id from public.parameter_gaji limit 1), 20, true)$$,
  'Akses ditolak', 'Motoris tidak bisa pratinjau slip');
select pg_temp.harus_gagal($$select public.pratinjau_slip_nilai(pg_temp.nilai_gaji(2369380, 3, 1), 20, true)$$,
  'Akses ditolak', 'Motoris tidak bisa pratinjau nilai gaji');
select pg_temp.harus_gagal($$select public.simpan_aturan_insentif(null, pg_temp.aturan('ec_p1:9:n,ec_p2:9:n,ec_gdp:9:n,omset:9:n,call:0:y,kopi:0:y,hk:0:y'))$$,
  'Akses ditolak', 'Motoris tidak bisa simpan aturan insentif');
select pg_temp.harus_gagal($$select public.hapus_aturan_insentif_periode('11111111-0000-0000-0000-000000000005')$$,
  'Akses ditolak', 'Motoris tidak bisa hapus aturan insentif');
select pg_temp.harus_gagal($$insert into public.aturan_insentif (periode_id, kpi, nominal, is_penentu) values ('11111111-0000-0000-0000-000000000005', 'call', 9, true)$$,
  '%row-level security%', 'Motoris tidak bisa insert aturan insentif langsung');
select pg_temp.harus_gagal($$insert into public.parameter_gaji (berlaku_mulai, gaji_pokok_harian, uang_bensin_harian, uang_makan_harian,
    tunjangan_tetap, dasar_upah_bpjs, persen_bpjs_tk, persen_bpjs_kes, jaminan, biaya_transfer_non_bca)
  values ('2027-01-01', 1, 1, 1, 1, 1, 1, 1, 1, 1)$$,
  '%row-level security%', 'Motoris tidak bisa insert parameter gaji');
update setting_umum set nama_pgl = 'Diubah motoris' where id = 1;
commit;
select pg_temp.cek((select nama_pgl is distinct from 'Diubah motoris' from setting_umum), 'Motoris tidak bisa ubah setting umum');

-- 19. Insentif (0020)
-- Aturan default: EC P1 150.000, EC P2 100.000, EC GDP 100.000, Omset 150.000, Call/Kopi/HK 0; penentu Call, Kopi, HK.
-- Agustus 2026 (sudah selesai): target 20/10/5/60/40/30/20 (EC P1/EC P2/GDP/Omset/Call/Kopi/HK).
--   Budi override 22/11/5/60/45/32/20 → LOLOS; Cici sama tetapi Call 38 → GUGUR; Eka target Call 0 → target_tidak_ada.
create or replace function pg_temp.insentif(p_periode uuid, p_karyawan uuid) returns text language sql as $$
  select format('%s/%s/%s/%s/%s/%s/%s/%s/%s', status_kpi, insentif_ec_p1, insentif_ec_p2, insentif_ec_gdp,
                insentif_omset, insentif_call, insentif_kopi, insentif_hk, total)
  from public.insentif where periode_id = p_periode and karyawan_id = p_karyawan and dihapus_pada is null;
$$;
create or replace function pg_temp.id_insentif(p_periode uuid, p_karyawan uuid) returns uuid language sql as $$
  select id from public.insentif where periode_id = p_periode and karyawan_id = p_karyawan and dihapus_pada is null;
$$;
create or replace function pg_temp.kedaluwarsa(p_periode uuid, p_karyawan uuid) returns boolean language sql as $$
  select kedaluwarsa from public.v_insentif where periode_id = p_periode and karyawan_id = p_karyawan;
$$;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into periode_kpi (id, bulan, tahun, tgl_mulai, tgl_selesai)
values ('11111111-0000-0000-0000-000000000007', 8, 2026, '2026-08-01', '2026-08-31');
insert into target_kpi (periode_id, karyawan_id, ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk) values
 ('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b1', 20, 10, 5, 60, 40, 30, 20),
 ('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b2', 20, 10, 5, 60, 40, 30, 20),
 ('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000e1', 20, 10, 5, 60, 0, 30, 20);
select public.override_realisasi('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b1',
  '{"ec_p1":22,"ec_p2":11,"ec_gdp":5,"omset":60,"call":45,"kopi":32,"hk_aktual":20}', 'Data lapangan Agustus');
select public.override_realisasi('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b2',
  '{"ec_p1":22,"ec_p2":11,"ec_gdp":5,"omset":60,"call":38,"kopi":32,"hk_aktual":20}', 'Data lapangan Agustus');
select pg_temp.cek((select string_agg(status_kpi::text, '/' order by karyawan_id) from realisasi_kpi
                    where periode_id = '11111111-0000-0000-0000-000000000007') = 'lolos/gugur/target_tidak_ada',
  'Realisasi Agustus: Budi LOLOS, Cici GUGUR, Eka target_tidak_ada');

select pg_temp.cek((select r = '{"dibuat":3,"ditimpa":0,"dilewati":0,"peringatan":null}'::jsonb
                    from public.generate_insentif('11111111-0000-0000-0000-000000000007') r),
  'Generate Agustus: 3 dibuat, tanpa peringatan (periode sudah selesai)');
select pg_temp.cek(pg_temp.insentif('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b1')
                   = 'lolos/150000/100000/100000/150000/0/0/0/500000',
  'LOLOS: 150.000/100.000/100.000/150.000/0/0/0, total 500.000');
select pg_temp.cek(pg_temp.insentif('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b2')
                   = 'gugur/0/0/0/0/0/0/0/0', 'GUGUR: semua 0');
select pg_temp.cek(pg_temp.insentif('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000e1')
                   = 'target_tidak_ada/0/0/0/0/0/0/0/0', 'Target tidak ada: semua 0 (keputusan No. 5)');
select pg_temp.cek((select r = '{"dibuat":0,"ditimpa":0,"dilewati":3,"peringatan":null}'::jsonb
                    from public.generate_insentif('11111111-0000-0000-0000-000000000007') r),
  'Generate kedua kali: semua dilewati');
select pg_temp.cek(not exists (select 1 from v_insentif where periode_id = '11111111-0000-0000-0000-000000000007' and kedaluwarsa),
  'Baru digenerate → tidak kedaluwarsa');
select pg_temp.harus_gagal($$select public.generate_insentif('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000d1')$$,
  'Karyawan ini belum punya realisasi di periode Agustus 2026', 'Generate satu motoris tanpa realisasi ditolak');

-- Aturan periode EC P1 175.000 → kedaluwarsa; tandai dibayar ditolak; timpa → 525.000 (id tetap).
select set_config('uji.id_b1', pg_temp.id_insentif('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b1')::text, false);
select public.simpan_aturan_insentif('11111111-0000-0000-0000-000000000007',
  pg_temp.aturan('ec_p1:175000:n,ec_p2:100000:n,ec_gdp:100000:n,omset:150000:n,call:0:y,kopi:0:y,hk:0:y'));
select pg_temp.cek(pg_temp.kedaluwarsa('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b1')
               and not pg_temp.kedaluwarsa('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b2'),
  'Aturan berubah → Budi kedaluwarsa; Cici (GUGUR, tetap 0) tidak');
select pg_temp.harus_gagal($$select public.tandai_insentif_dibayar(array[current_setting('uji.id_b1')::uuid], '2026-09-30')$$,
  'Realisasi Budi Agustus 2026 berubah, generate ulang dulu', 'Tandai dibayar insentif kedaluwarsa ditolak');
select pg_temp.cek((select r ->> 'ditimpa' = '1' from public.generate_insentif('11111111-0000-0000-0000-000000000007',
                    '00000000-0000-0000-0000-0000000000b1', true) r),
  'Generate ulang satu motoris: 1 ditimpa');
select pg_temp.cek(pg_temp.insentif('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b1')
                   = 'lolos/175000/100000/100000/150000/0/0/0/525000'
               and pg_temp.id_insentif('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b1')
                   = current_setting('uji.id_b1')::uuid
               and not pg_temp.kedaluwarsa('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b1'),
  'Aturan periode EC P1 175.000 → total 525.000; baris sama ditimpa; tidak kedaluwarsa lagi');

-- Kembali ke default; target EC GDP 0 → komponen GDP 0 → 400.000.
select public.hapus_aturan_insentif_periode('11111111-0000-0000-0000-000000000007');
update target_kpi set ec_gdp = 0
where periode_id = '11111111-0000-0000-0000-000000000007' and karyawan_id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.cek((select r = '{"dibuat":0,"ditimpa":3,"dilewati":0,"peringatan":null}'::jsonb
                    from public.generate_insentif('11111111-0000-0000-0000-000000000007', null, true) r),
  'Generate ulang semua yang belum dibayar: 3 ditimpa');
select pg_temp.cek(pg_temp.insentif('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b1')
                   = 'lolos/150000/100000/0/150000/0/0/0/400000',
  'Target EC GDP 0 → komponen GDP 0, total 400.000');
update target_kpi set ec_gdp = 5
where periode_id = '11111111-0000-0000-0000-000000000007' and karyawan_id = '00000000-0000-0000-0000-0000000000b1';
select public.generate_insentif('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b1', true);
select pg_temp.cek(pg_temp.insentif('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b1') like '%/500000',
  'Target GDP dipulihkan → 500.000');

-- Tandai dibayar (banyak sekaligus).
select pg_temp.harus_gagal($$select public.tandai_insentif_dibayar(array[current_setting('uji.id_b1')::uuid], '2026-11-07')$$,
  'Tanggal bayar tidak boleh di masa depan', 'Tanggal bayar masa depan ditolak');
select pg_temp.harus_gagal($$select public.tandai_insentif_dibayar('{}', '2026-09-30')$$,
  'Pilih minimal satu insentif', 'Tandai dibayar tanpa pilihan ditolak');
select pg_temp.cek(public.tandai_insentif_dibayar(array[
    current_setting('uji.id_b1')::uuid,
    pg_temp.id_insentif('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b2')], '2026-09-30') = 2,
  'Tandai dibayar 2 insentif sekaligus');
select pg_temp.cek((select (status_bayar, dibayar_pada) = ('sudah'::status_bayar, '2026-09-30'::date)
                    from v_insentif where id = current_setting('uji.id_b1')::uuid)
               and not pg_temp.kedaluwarsa('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b1'),
  'Status sudah + tanggal bayar 30 Sep');
select pg_temp.harus_gagal($$select public.tandai_insentif_dibayar(array[current_setting('uji.id_b1')::uuid], '2026-10-01')$$,
  'Insentif Budi Agustus 2026 sudah dibayar', 'Tandai dibayar dua kali ditolak');

-- Sudah dibayar: tidak ditimpa, tidak bisa dihapus.
select public.simpan_aturan_insentif('11111111-0000-0000-0000-000000000007',
  pg_temp.aturan('ec_p1:175000:n,ec_p2:100000:n,ec_gdp:100000:n,omset:150000:n,call:0:y,kopi:0:y,hk:0:y'));
select pg_temp.cek((select r = '{"dibuat":0,"ditimpa":1,"dilewati":2,"peringatan":null}'::jsonb
                    from public.generate_insentif('11111111-0000-0000-0000-000000000007', null, true) r)
               and pg_temp.insentif('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b1') like '%/500000'
               and not pg_temp.kedaluwarsa('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b1'),
  'Timpa: yang sudah dibayar dilewati (tetap 500.000, tidak ditandai kedaluwarsa)');
select public.hapus_aturan_insentif_periode('11111111-0000-0000-0000-000000000007');
select pg_temp.harus_gagal($$select public.hapus_insentif(current_setting('uji.id_b1')::uuid, 'Salah input')$$,
  'Insentif yang sudah dibayar tidak bisa dihapus%', 'Hapus insentif yang sudah dibayar ditolak');

-- Batal dibayar: alasan wajib, tercatat di audit.
select pg_temp.harus_gagal($$select public.batal_dibayar(current_setting('uji.id_b1')::uuid, ' ')$$,
  'Alasan wajib diisi%', 'Batal dibayar tanpa alasan ditolak');
select public.batal_dibayar(current_setting('uji.id_b1')::uuid, 'Transfer gagal');
select pg_temp.cek((select (status_bayar, dibayar_pada) = ('belum'::status_bayar, null::date)
                    from insentif where id = current_setting('uji.id_b1')::uuid)
               and (select count(*) from audit_log where tabel = 'insentif' and aksi = 'UPDATE'
                    and record_id = current_setting('uji.id_b1') and alasan = 'Transfer gagal') = 1,
  'Batal dibayar → belum, audit beralasan');
select pg_temp.harus_gagal($$select public.batal_dibayar(current_setting('uji.id_b1')::uuid, 'Lagi')$$,
  'Insentif ini belum dibayar', 'Batal dibayar insentif yang belum dibayar ditolak');

-- Realisasi hilang (target Eka dihapus, tanpa rekap) → insentif belum dibayar kedaluwarsa; generate tidak menyentuhnya.
select set_config('uji.id_e1', pg_temp.id_insentif('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000e1')::text, false);
select public.hapus_target((select id from target_kpi where periode_id = '11111111-0000-0000-0000-000000000007'
                            and karyawan_id = '00000000-0000-0000-0000-0000000000e1' and dihapus_pada is null), 'Salah karyawan');
select pg_temp.cek(not exists (select 1 from realisasi_kpi where periode_id = '11111111-0000-0000-0000-000000000007'
                               and karyawan_id = '00000000-0000-0000-0000-0000000000e1')
               and pg_temp.kedaluwarsa('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000e1'),
  'Baris realisasi hilang → insentif belum dibayar kedaluwarsa');
select pg_temp.cek((select r = '{"dibuat":0,"ditimpa":1,"dilewati":1,"peringatan":null}'::jsonb
                    from public.generate_insentif('11111111-0000-0000-0000-000000000007', null, true) r)
               and pg_temp.kedaluwarsa('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000e1'),
  'Generate ulang hanya peserta yang punya realisasi; insentif Eka tetap kedaluwarsa');
select pg_temp.harus_gagal($$select public.tandai_insentif_dibayar(array[current_setting('uji.id_e1')::uuid], '2026-09-30')$$,
  'Realisasi Eka Agustus 2026 berubah, generate ulang dulu', 'Tandai dibayar insentif tanpa realisasi ditolak');

-- Hapus = soft delete, alasan wajib, audit.
select pg_temp.harus_gagal($$select public.hapus_insentif(current_setting('uji.id_e1')::uuid, '')$$,
  'Alasan wajib diisi%', 'Hapus insentif tanpa alasan ditolak');
select public.hapus_insentif(current_setting('uji.id_e1')::uuid, 'Target dihapus');
select pg_temp.cek(not exists (select 1 from v_insentif where id = current_setting('uji.id_e1')::uuid)
               and (select dihapus_pada is not null from insentif where id = current_setting('uji.id_e1')::uuid)
               and (select count(*) from audit_log where tabel = 'insentif' and record_id = current_setting('uji.id_e1')
                    and alasan = 'Target dihapus') = 1,
  'Hapus insentif: soft delete, hilang dari v_insentif, audit beralasan');
select pg_temp.harus_gagal($$select public.hapus_insentif(current_setting('uji.id_e1')::uuid, 'Lagi')$$,
  'Insentif tidak ditemukan', 'Hapus dua kali ditolak');
commit;

-- Insentif dipakai slip: batal dibayar ditolak bila slip final; hapus ditolak bila dipakai slip apa pun (draft juga).
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into slip_gaji (karyawan_id, bulan, tahun, insentif_id, parameter_gaji_id, status, final_pada) values
 ('00000000-0000-0000-0000-0000000000b2', 9, 2026, pg_temp.id_insentif('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b2'),
  public.parameter_gaji_untuk_bulan(9, 2026), 'final', now()),
 ('00000000-0000-0000-0000-0000000000b1', 11, 2026, current_setting('uji.id_b1')::uuid,
  public.parameter_gaji_untuk_bulan(11, 2026), 'draft', null);
select pg_temp.harus_gagal($$select public.batal_dibayar(pg_temp.id_insentif('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b2'), 'Koreksi')$$,
  'Insentif sudah dipakai slip gaji September 2026 (final); ubah slip dulu', 'Batal dibayar ditolak bila dipakai slip final');
select pg_temp.harus_gagal($$select public.hapus_insentif(current_setting('uji.id_b1')::uuid, 'Koreksi')$$,
  'Insentif dipakai slip gaji November 2026 (draft); hapus atau ubah slip dulu', 'Hapus ditolak bila dipakai slip draft');
select pg_temp.cek((select status_slip = 'draft' from v_insentif where id = current_setting('uji.id_b1')::uuid),
  'v_insentif menampilkan status slip pemakai');
rollback;

-- November (2–6 Nov, hari ini 6 Nov → belum selesai): peringatan; kedaluwarsa setelah koreksi rekap.
-- Eka: realisasi 3/40/20/10/5/60/11 (HK/Call/EC P1/EC P2/GDP/Omset/Kopi) vs target 20/10/5/60/40/10/3 → LOLOS 500.000.
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.cek((select r = '{"dibuat":1,"ditimpa":0,"dilewati":0,"peringatan":"Periode belum selesai, insentif bisa berubah"}'::jsonb
                    from public.generate_insentif('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1') r),
  'Generate periode belum selesai: dibuat + peringatan');
select pg_temp.cek(pg_temp.insentif('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1')
                   = 'lolos/150000/100000/100000/150000/0/0/0/500000', 'Eka November: 500.000');
select pg_temp.harus_gagal($$select public.tandai_insentif_dibayar(array[pg_temp.id_insentif('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1')], '2026-11-06')$$,
  'Periode November 2026 belum selesai; insentif belum bisa dibayar', 'Tandai dibayar periode belum selesai ditolak');
-- Koreksi 3 Nov: EC P1 19 → 1 → (21 + 1 + 20) / 3 = 14 < 20 → komponen EC P1 0 (bukan penentu, tetap LOLOS).
select public.koreksi_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-03', pg_temp.data_rekap(38, 1, 9, 'DSP:6:32,LBD:4:30,KOP:1:3'), 'Salah input EC P1');
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') = '3/40/14/10/5/60/11/lolos'
               and pg_temp.kedaluwarsa('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1'),
  'Koreksi rekap mengubah hasil → kedaluwarsa (Realisasi berubah, generate ulang)');
select public.generate_insentif('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1', true);
select pg_temp.cek(pg_temp.insentif('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1')
                   = 'lolos/0/100000/100000/150000/0/0/0/350000'
               and not pg_temp.kedaluwarsa('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1'),
  'Generate ulang → 350.000, penanda hilang');
select public.koreksi_rekap('00000000-0000-0000-0000-0000000000e1', '2026-11-03', pg_temp.data_rekap(38, 19, 9, 'DSP:6:32,LBD:4:30,KOP:1:3'), 'Kembalikan uji');
select public.generate_insentif('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1', true);
select pg_temp.cek(pg_temp.realisasi('00000000-0000-0000-0000-0000000000e1') = '3/40/20/10/5/60/11/lolos'
               and pg_temp.insentif('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1') like '%/500000'
               and not pg_temp.kedaluwarsa('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1'),
  'Rekap dipulihkan + generate ulang → 500.000');
-- Hitung ulang tanpa perubahan angka tidak membuat kedaluwarsa (bandingkan hasil, bukan waktu).
select public.hitung_ulang_realisasi('11111111-0000-0000-0000-000000000005');
select pg_temp.cek(not pg_temp.kedaluwarsa('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1'),
  'Hitung ulang tanpa perubahan → tidak kedaluwarsa');
commit;

-- Motoris: hanya melihat insentif miliknya, tidak bisa menulis.
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.cek((select count(*) from v_insentif) = 1
               and (select bool_and(karyawan_id = '00000000-0000-0000-0000-0000000000e1') from insentif)
               and (select not kedaluwarsa and total = 500000 from v_insentif),
  'Motoris: hanya insentif miliknya (v_insentif & tabel), penanda terbaca');
select pg_temp.harus_gagal($$select public.generate_insentif('11111111-0000-0000-0000-000000000005')$$,
  'Akses ditolak', 'Motoris tidak bisa generate insentif');
select pg_temp.harus_gagal($$select public.tandai_insentif_dibayar(array[pg_temp.id_insentif('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1')], '2026-11-06')$$,
  'Akses ditolak', 'Motoris tidak bisa tandai dibayar');
select pg_temp.harus_gagal($$select public.batal_dibayar(pg_temp.id_insentif('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1'), 'Coba-coba')$$,
  'Akses ditolak', 'Motoris tidak bisa batal dibayar');
select pg_temp.harus_gagal($$select public.hapus_insentif(pg_temp.id_insentif('11111111-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e1'), 'Coba-coba')$$,
  'Akses ditolak', 'Motoris tidak bisa hapus insentif');
select pg_temp.harus_gagal($$insert into public.insentif (periode_id, karyawan_id, status_kpi) values ('11111111-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000e1', 'lolos')$$,
  '%row-level security%', 'Motoris tidak bisa insert insentif langsung');
update insentif set status_bayar = 'sudah', dibayar_pada = '2026-11-06' where karyawan_id = '00000000-0000-0000-0000-0000000000e1';
commit;
select pg_temp.cek((select status_bayar = 'belum' from insentif where periode_id = '11111111-0000-0000-0000-000000000005'
                    and karyawan_id = '00000000-0000-0000-0000-0000000000e1' and dihapus_pada is null),
  'Motoris tidak bisa mengubah insentif langsung');

-- 20. Slip gaji (0021)
-- Parameter awal: 82.500 / 25.000 / 22.500 harian, tunjangan 350.000, BPJS 3% & 1% × 2.369.380 (71.081 + 23.694),
-- jaminan 100.000, transfer non-BCA 6.500. Hari ini 6 Nov 2026.
-- Fajar (f1): rekap semua Senin–Jumat 16 Sep–15 Okt (22 hari). Gita (f2): sama kecuali 12–15 Okt (18 hari).
-- Insentif September (periode KPI bulan N-1 slip Oktober): keduanya LOLOS 500.000.
create or replace function pg_temp.id_slip(p_karyawan uuid, p_bulan int, p_tahun int) returns uuid language sql as $$
  select id from public.slip_gaji where karyawan_id = p_karyawan and bulan = p_bulan and tahun = p_tahun and dihapus_pada is null;
$$;
create or replace function pg_temp.sg(p_karyawan uuid) returns text language sql as $$
  select format('%s/%s/%s/%s/%s/%s/%s', hk_aktual, hk_target, insentif, total_penerimaan, total_potongan, diterima, status)
  from public.slip_gaji where karyawan_id = p_karyawan and bulan = 10 and tahun = 2026 and dihapus_pada is null;
$$;
create or replace function pg_temp.peringatan(p_karyawan uuid) returns text[] language sql as $$
  select peringatan from public.v_slip_gaji where karyawan_id = p_karyawan and bulan = 10 and tahun = 2026;
$$;

insert into auth.users (id, email, raw_app_meta_data) values
 ('00000000-0000-0000-0000-0000000000f1', 'fajar@cws.test', '{"role":"motoris","nama":"Fajar","id_karyawan":"KRY006"}'),
 ('00000000-0000-0000-0000-0000000000f2', 'gita@cws.test',  '{"role":"motoris","nama":"Gita","id_karyawan":"KRY007"}');
-- Rekap dimasukkan langsung tanpa trigger (hanya tanggal yang dibutuhkan slip).
set session_replication_role = replica;
insert into rekap_harian (karyawan_id, tanggal, call)
select k, d::date, 10
from unnest(array['00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f2']::uuid[]) k,
     generate_series('2026-09-16'::date, '2026-10-15'::date, interval '1 day') d
where extract(isodow from d) < 6
  and not (k = '00000000-0000-0000-0000-0000000000f2' and d >= '2026-10-12');
set session_replication_role = origin;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into periode_kpi (id, bulan, tahun, tgl_mulai, tgl_selesai)
values ('11111111-0000-0000-0000-000000000008', 9, 2026, '2026-09-01', '2026-09-30');
insert into target_kpi (periode_id, karyawan_id, ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk) values
 ('11111111-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000f1', 20, 10, 5, 60, 40, 30, 20),
 ('11111111-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000f2', 20, 10, 5, 60, 40, 30, 20);
select public.override_realisasi('11111111-0000-0000-0000-000000000008', k,
  '{"ec_p1":22,"ec_p2":11,"ec_gdp":5,"omset":60,"call":45,"kopi":32,"hk_aktual":20}', 'Data lapangan September')
from unnest(array['00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f2']::uuid[]) k;
select public.generate_insentif('11111111-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000f1');

-- Periode gaji default (keputusan No. 12, 13).
select pg_temp.cek((select (r ->> 'tgl_mulai', r ->> 'tgl_selesai', r ->> 'tanggal_bayar', (r ->> 'hk_target')::int)
                           = ('2026-09-16', '2026-10-15', '2026-10-30', 22)
                    from public.info_periode_gaji(10, 2026) r),
  'Periode gaji Oktober 2026 = 16 Sep–15 Okt, bayar 30 Okt, HK target 22');
select pg_temp.cek((select (r ->> 'tgl_mulai', r ->> 'tgl_selesai', r ->> 'tanggal_bayar', r ->> 'tersimpan')
                           = ('2028-01-16', '2028-02-15', '2028-02-28', 'false')
                    from public.info_periode_gaji(2, 2028) r)
               and (select r ->> 'tgl_mulai' = '2026-12-16' from public.info_periode_gaji(1, 2027) r),
  'Februari 2028 (kabisat) dibayar 28 Feb; slip Januari mulai 16 Desember tahun lalu');

-- Generate & contoh hitung.
select pg_temp.cek((select r = '{"dibuat":1,"dilewati":0,"peringatan":[]}'::jsonb
                    from public.generate_slip(10, 2026, '00000000-0000-0000-0000-0000000000f1') r),
  'Generate slip Oktober Fajar: 1 dibuat, tanpa peringatan');
select pg_temp.cek(pg_temp.sg('00000000-0000-0000-0000-0000000000f1') = '22/22/500000/3710000/201275/3508725/draft',
  'HK 22 + insentif 500.000, bukan BCA: penerimaan 3.710.000, potongan 201.275, diterima 3.508.725');
select pg_temp.cek((select (nomor_slip, parameter_gaji_id, periode_gaji_id, insentif_id)
                           = ('SLIP/2026/OKT/002', public.parameter_gaji_untuk_bulan(10, 2026),
                              (select id from periode_gaji where bulan = 10 and tahun = 2026),
                              pg_temp.id_insentif('11111111-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000f1'))
                    from v_slip_gaji where karyawan_id = '00000000-0000-0000-0000-0000000000f1'),
  'Nomor SLIP/2026/OKT/002 (001 = slip Budi), parameter No. 16, periode gaji, insentif September');
select pg_temp.cek((select r = '{"dibuat":0,"dilewati":1,"peringatan":[]}'::jsonb
                    from public.generate_slip(10, 2026, '00000000-0000-0000-0000-0000000000f1') r),
  'Generate kedua kali dilewati');
update profiles set bank = 'BCA' where id = '00000000-0000-0000-0000-0000000000f1';
select public.ubah_slip_draft(pg_temp.id_slip('00000000-0000-0000-0000-0000000000f1', 10, 2026), null, null, 0);
select pg_temp.cek(pg_temp.sg('00000000-0000-0000-0000-0000000000f1') = '22/22/500000/3710000/194775/3515225/draft',
  'Bank BCA + ubah draft → hitung ulang: tanpa biaya transfer, diterima 3.515.225');

select pg_temp.cek((select r = '{"dibuat":1,"dilewati":0,"peringatan":["Gita: Insentif September 2026 belum digenerate"]}'::jsonb
                    from public.generate_slip(10, 2026, '00000000-0000-0000-0000-0000000000f2') r),
  'Generate Gita: peringatan insentif belum digenerate');
select pg_temp.cek(pg_temp.sg('00000000-0000-0000-0000-0000000000f2') = '18/22/0/2690000/201275/2488725/draft',
  'HK 18 tanpa insentif: diterima 2.488.725');
select pg_temp.harus_gagal($$select public.finalkan_slip(array[pg_temp.id_slip('00000000-0000-0000-0000-0000000000f1', 10, 2026),
                                                              pg_temp.id_slip('00000000-0000-0000-0000-0000000000f2', 10, 2026)])$$,
  'Insentif September 2026 Gita belum digenerate', 'Final ditolak: ada realisasi bulan lalu tapi insentif belum digenerate');
select pg_temp.cek(pg_temp.sg('00000000-0000-0000-0000-0000000000f1') like '%/draft', 'Final semua-atau-tidak: Fajar tetap draft');

-- Insentif dibayar terpisah (menu Insentif) → masuk slip 0 + peringatan; batal bayar → masuk lagi.
select public.generate_insentif('11111111-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000f2');
select public.tandai_insentif_dibayar(array[pg_temp.id_insentif('11111111-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000f2')], '2026-10-20');
select public.ubah_slip_draft(pg_temp.id_slip('00000000-0000-0000-0000-0000000000f2', 10, 2026), null, null, 0);
select pg_temp.cek(pg_temp.sg('00000000-0000-0000-0000-0000000000f2') = '18/22/0/2690000/201275/2488725/draft'
               and pg_temp.peringatan('00000000-0000-0000-0000-0000000000f2')
                   = array['Insentif September 2026 sudah dibayar terpisah tanggal 20 Oktober 2026'],
  'Insentif dibayar terpisah → insentif slip 0 + peringatan tanggal bayar');
select public.batal_dibayar(pg_temp.id_insentif('11111111-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000f2'), 'Salah tandai');
select pg_temp.cek(pg_temp.peringatan('00000000-0000-0000-0000-0000000000f2')
                   = array['Nilai insentif berubah; angka diperbarui saat disimpan ulang atau difinalkan'],
  'Batal bayar di menu Insentif → slip draft ditandai insentif berubah');
select public.ubah_slip_draft(pg_temp.id_slip('00000000-0000-0000-0000-0000000000f2', 10, 2026), null, null, 0);
select pg_temp.cek(pg_temp.sg('00000000-0000-0000-0000-0000000000f2') = '18/22/500000/3190000/201275/2988725/draft'
               and pg_temp.peringatan('00000000-0000-0000-0000-0000000000f2') = '{}',
  'Ubah draft memasukkan 500.000 lagi');

-- HK manual + PPh 21.
select pg_temp.harus_gagal($$select public.ubah_slip_draft(pg_temp.id_slip('00000000-0000-0000-0000-0000000000f2', 10, 2026), null, 32, 0)$$,
  'HK aktual harus bilangan bulat 0–31', 'HK aktual 32 ditolak');
select pg_temp.harus_gagal($$select public.ubah_slip_draft(pg_temp.id_slip('00000000-0000-0000-0000-0000000000f2', 10, 2026), null, null, -1)$$,
  'PPh 21 harus bilangan bulat ≥ 0', 'PPh 21 negatif ditolak');
select public.ubah_slip_draft(pg_temp.id_slip('00000000-0000-0000-0000-0000000000f2', 10, 2026), null, 20, 50000);
select pg_temp.cek(pg_temp.sg('00000000-0000-0000-0000-0000000000f2') = '20/22/500000/3450000/251275/3198725/draft'
               and (select hk_aktual_manual and not hk_target_manual from slip_gaji
                    where id = pg_temp.id_slip('00000000-0000-0000-0000-0000000000f2', 10, 2026))
               and 'HK diubah manual, periode gaji berubah — periksa' = any (pg_temp.peringatan('00000000-0000-0000-0000-0000000000f2')),
  'HK aktual manual 20 + PPh 21 50.000: diterima 3.198.725, penanda manual + peringatan');

-- Ubah periode gaji → slip draft dihitung ulang; HK manual dipertahankan.
select pg_temp.cek((select r -> 'jumlah' = '{"draft":3,"final":0,"dibayar":0,"hk_manual":1}'::jsonb
                    from public.info_periode_gaji(10, 2026) r),
  'Info periode: 3 slip draft (Budi, Fajar, Gita), 1 ber-HK manual');
select pg_temp.cek((select r - 'id' = '{"dihitung_ulang":3,"hk_manual":1}'::jsonb
                    from public.simpan_periode_gaji(10, 2026, '2026-09-16', '2026-10-14', '2026-10-30') r),
  'Selesai 14 Okt: 3 draft dihitung ulang, 1 ber-HK manual');
select pg_temp.cek(pg_temp.sg('00000000-0000-0000-0000-0000000000f1') = '21/21/500000/3580000/194775/3385225/draft'
               and pg_temp.sg('00000000-0000-0000-0000-0000000000f2') = '20/21/500000/3450000/251275/3198725/draft'
               and 'HK diubah manual, periode gaji berubah — periksa' = any (pg_temp.peringatan('00000000-0000-0000-0000-0000000000f2'))
               and (select count(*) from audit_log where tabel = 'periode_gaji' and aksi = 'UPDATE') = 1,
  'HK aktual & target otomatis ikut periode (21); HK aktual manual tetap 20 + peringatan; perubahan diaudit');
select public.ubah_slip_draft(pg_temp.id_slip('00000000-0000-0000-0000-0000000000f2', 10, 2026), null, null, 50000);
select pg_temp.cek(pg_temp.sg('00000000-0000-0000-0000-0000000000f2') = '18/21/500000/3190000/251275/2938725/draft'
               and pg_temp.peringatan('00000000-0000-0000-0000-0000000000f2') = '{}',
  'Kembalikan ke otomatis → HK aktual mengikuti rekap (18), peringatan hilang');
select public.simpan_periode_gaji(10, 2026, '2026-09-16', '2026-10-15', '2026-10-30');
select pg_temp.cek(pg_temp.sg('00000000-0000-0000-0000-0000000000f1') = '22/22/500000/3710000/194775/3515225/draft'
               and (select not hk_target_manual from periode_gaji where bulan = 10 and tahun = 2026),
  'Periode dipulihkan → Fajar kembali 22/22');
select pg_temp.harus_gagal($$select public.simpan_periode_gaji(10, 2026, '2026-09-10', '2026-10-15', '2026-10-30')$$,
  'Rentang tanggal bertumpuk dengan periode gaji bulan lain', 'Rentang periode gaji bertumpuk ditolak');

-- Final mengambil ulang insentif; insentif kedaluwarsa ditolak.
select public.simpan_aturan_insentif('11111111-0000-0000-0000-000000000008',
  pg_temp.aturan('ec_p1:175000:n,ec_p2:100000:n,ec_gdp:100000:n,omset:150000:n,call:0:y,kopi:0:y,hk:0:y'));
select pg_temp.harus_gagal($$select public.finalkan_slip(array[pg_temp.id_slip('00000000-0000-0000-0000-0000000000f1', 10, 2026)])$$,
  'Insentif September 2026 Fajar kedaluwarsa, generate ulang dulu', 'Final ditolak bila insentif kedaluwarsa');
select pg_temp.cek((select r ->> 'ditimpa' = '2' from public.generate_insentif('11111111-0000-0000-0000-000000000008', null, true) r),
  'Generate ulang insentif September (slip masih draft): 2 ditimpa');
select pg_temp.cek(public.finalkan_slip(array[pg_temp.id_slip('00000000-0000-0000-0000-0000000000f1', 10, 2026),
                                              pg_temp.id_slip('00000000-0000-0000-0000-0000000000f2', 10, 2026)]) = 2, 'Finalkan 2 slip');
select pg_temp.cek(pg_temp.sg('00000000-0000-0000-0000-0000000000f1') = '22/22/525000/3735000/194775/3540225/final'
               and pg_temp.sg('00000000-0000-0000-0000-0000000000f2') = '18/22/525000/3215000/251275/2963725/final'
               and (select bool_and(final_pada is not null) from slip_gaji where bulan = 10 and tahun = 2026 and status = 'final'),
  'Final mengambil ulang insentif yang di-generate ulang (525.000)');
select pg_temp.harus_gagal($$select public.simpan_periode_gaji(10, 2026, '2026-09-16', '2026-10-15', '2026-10-29')$$,
  'Sudah ada slip final/dibayar Oktober 2026%', 'Ubah periode gaji ditolak bila ada slip final');
select pg_temp.harus_gagal($$select public.ubah_slip_draft(pg_temp.id_slip('00000000-0000-0000-0000-0000000000f1', 10, 2026), null, null, 0)$$,
  'Hanya slip draft yang bisa diubah', 'Slip final tidak bisa diubah');
select pg_temp.harus_gagal($$select public.hapus_slip(pg_temp.id_slip('00000000-0000-0000-0000-0000000000f2', 10, 2026), 'Salah')$$,
  'Hanya slip draft yang bisa dihapus', 'Slip final tidak bisa dihapus');
select pg_temp.harus_gagal($$select public.batal_final(pg_temp.id_slip('00000000-0000-0000-0000-0000000000f2', 10, 2026), ' ')$$,
  'Alasan wajib diisi%', 'Batal final tanpa alasan ditolak');
select public.batal_final(pg_temp.id_slip('00000000-0000-0000-0000-0000000000f2', 10, 2026), 'Koreksi PPh');
select pg_temp.cek(pg_temp.sg('00000000-0000-0000-0000-0000000000f2') like '%/draft'
               and (select count(*) from audit_log where tabel = 'slip_gaji' and alasan = 'Koreksi PPh'
                    and record_id = pg_temp.id_slip('00000000-0000-0000-0000-0000000000f2', 10, 2026)::text) = 1,
  'Batal final → draft, audit beralasan');
select public.finalkan_slip(array[pg_temp.id_slip('00000000-0000-0000-0000-0000000000f2', 10, 2026)]);

-- Dibayar: insentif ikut ditandai; menu Insentif menolak ubah insentif yang dipakai slip final/dibayar.
select pg_temp.harus_gagal($$select public.tandai_slip_dibayar(array[pg_temp.id_slip('00000000-0000-0000-0000-0000000000f2', 10, 2026)], '2026-11-07')$$,
  '%di masa depan%', 'Tanggal bayar slip masa depan ditolak');
select pg_temp.harus_gagal($$select public.tandai_slip_dibayar(array[pg_temp.id_slip('00000000-0000-0000-0000-0000000000b1', 10, 2026)])$$,
  'Slip Budi Oktober 2026 harus final sebelum ditandai dibayar', 'Slip draft tidak bisa ditandai dibayar');
select pg_temp.harus_gagal($$select public.tandai_insentif_dibayar(array[pg_temp.id_insentif('11111111-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000f2')], '2026-10-31')$$,
  'Insentif Gita September 2026 dipakai slip gaji Oktober 2026 (final); ubah lewat slip', 'Menu Insentif menolak tandai dibayar insentif yang dipakai slip final');
select pg_temp.cek(public.tandai_slip_dibayar(array[pg_temp.id_slip('00000000-0000-0000-0000-0000000000f1', 10, 2026)]) = 1,
  'Tandai dibayar (tanggal default periode gaji)');
select pg_temp.cek((select (status, dibayar_pada) = ('dibayar'::status_slip, '2026-10-30'::date) from slip_gaji
                    where id = pg_temp.id_slip('00000000-0000-0000-0000-0000000000f1', 10, 2026))
               and (select (status_bayar, dibayar_pada, dibayar_lewat_slip_id)
                           = ('sudah'::status_bayar, '2026-10-30'::date, pg_temp.id_slip('00000000-0000-0000-0000-0000000000f1', 10, 2026))
                    from insentif where id = pg_temp.id_insentif('11111111-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000f1')),
  'Slip dibayar 30 Okt; insentif terkait sudah dibayar lewat slip ini, tanggal sama');
select pg_temp.harus_gagal($$select public.batal_dibayar(pg_temp.id_insentif('11111111-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000f1'), 'Koreksi')$$,
  'Insentif sudah dipakai slip gaji Oktober 2026 (dibayar); ubah slip dulu', 'Menu Insentif menolak batal bayar insentif yang dipakai slip');
select public.batal_slip_dibayar(pg_temp.id_slip('00000000-0000-0000-0000-0000000000f1', 10, 2026), 'Transfer gagal');
select pg_temp.cek((select (status, dibayar_pada) = ('final'::status_slip, null::date) from slip_gaji
                    where id = pg_temp.id_slip('00000000-0000-0000-0000-0000000000f1', 10, 2026))
               and (select (status_bayar, dibayar_pada, dibayar_lewat_slip_id) = ('belum'::status_bayar, null::date, null::uuid)
                    from insentif where id = pg_temp.id_insentif('11111111-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000f1')),
  'Batal dibayar → slip final, insentif kembali belum');
select pg_temp.cek(public.tandai_slip_dibayar(array[pg_temp.id_slip('00000000-0000-0000-0000-0000000000f1', 10, 2026),
                                                    pg_temp.id_slip('00000000-0000-0000-0000-0000000000f2', 10, 2026)], '2026-10-31') = 2,
  'Tandai dibayar 2 slip sekaligus tanggal 31 Okt');
select pg_temp.cek((select count(*) from insentif where periode_id = '11111111-0000-0000-0000-000000000008'
                    and status_bayar = 'sudah' and dibayar_pada = '2026-10-31' and dibayar_lewat_slip_id is not null) = 2,
  'Kedua insentif ikut sudah dibayar lewat slip, tanggal 31 Okt');
select pg_temp.harus_gagal($$select public.simpan_pdf_slip(pg_temp.id_slip('00000000-0000-0000-0000-0000000000f1', 10, 2026), 'x/y.pdf')$$,
  'Path PDF tidak sesuai', 'Path PDF harus <karyawan_id>/<slip_id>.pdf');

-- Hapus draft: soft delete; nomor tidak dipakai ulang.
select public.hapus_slip(pg_temp.id_slip('00000000-0000-0000-0000-0000000000b1', 10, 2026), 'Salah generate');
select pg_temp.cek((select r ->> 'dibuat' = '1' from public.generate_slip(10, 2026, '00000000-0000-0000-0000-0000000000b1') r)
               and (select nomor_slip = 'SLIP/2026/OKT/004' from v_slip_gaji where karyawan_id = '00000000-0000-0000-0000-0000000000b1'
                    and bulan = 10 and tahun = 2026)
               and (select count(*) from slip_gaji where karyawan_id = '00000000-0000-0000-0000-0000000000b1' and bulan = 10
                    and tahun = 2026 and dihapus_pada is not null) = 1,
  'Hapus draft = soft delete; slip pengganti bernomor 004 (nomor lama tidak dipakai ulang)');

-- Parameter gaji (keputusan No. 16, 27).
select pg_temp.harus_gagal($$select public.generate_slip(12, 2024, '00000000-0000-0000-0000-0000000000f1')$$,
  'Parameter gaji untuk slip Desember 2024 belum ada%', 'Generate tanpa parameter gaji ditolak');
insert into parameter_gaji (id, berlaku_mulai, gaji_pokok_harian, uang_bensin_harian, uang_makan_harian,
  tunjangan_tetap, dasar_upah_bpjs, persen_bpjs_tk, persen_bpjs_kes, jaminan, biaya_transfer_non_bca)
values ('55555555-0000-0000-0000-000000000002', '2027-01-01', 90000, 25000, 22500, 350000, 2369380, 3, 1, 100000, 6500);
select public.generate_slip(1, 2027, '00000000-0000-0000-0000-0000000000f1');
select pg_temp.cek((select (parameter_gaji_id, hk_aktual, hk_target, diterima)
                           = ('55555555-0000-0000-0000-000000000002'::uuid, 0, public.hitung_hari_kerja('2026-12-16', '2027-01-15'), 350000 - 194775)
                    from slip_gaji where id = pg_temp.id_slip('00000000-0000-0000-0000-0000000000f1', 1, 2027)),
  'Slip Januari 2027 memakai parameter "mulai slip Januari 2027"; tanpa rekap → hanya tunjangan');
select pg_temp.harus_gagal($$update public.parameter_gaji set jaminan = 1 where id = '55555555-0000-0000-0000-000000000002'$$,
  'Sudah dipakai slip, buat baris baru', 'Parameter yang dipakai slip tidak bisa diubah (No. 27)');

-- Tanggal bayar default = least(tanggal bayar periode gaji, hari ini). Hari ini dipatok 29 Okt (sebelum tanggal bayar 30 Okt).
select public.finalkan_slip(array[pg_temp.id_slip('00000000-0000-0000-0000-0000000000b1', 10, 2026)]);
select set_config('uji.hari_ini', '2026-10-29', true);
select pg_temp.harus_gagal($$select public.tandai_slip_dibayar(array[pg_temp.id_slip('00000000-0000-0000-0000-0000000000b1', 10, 2026)], '2026-10-31')$$,
  '%di masa depan%', 'Hari ini 29 Okt: tanggal 31 Okt diisi manual ditolak');
select public.tandai_slip_dibayar(array[pg_temp.id_slip('00000000-0000-0000-0000-0000000000b1', 10, 2026)]);
select pg_temp.cek((select dibayar_pada = '2026-10-29' from slip_gaji where id = pg_temp.id_slip('00000000-0000-0000-0000-0000000000b1', 10, 2026)),
  'Hari ini 29 Okt: tandai dibayar tanpa tanggal tercatat 29 Okt (tanggal bayar 30 Okt belum tiba)');
select set_config('uji.hari_ini', '2026-11-06', true);

-- Insentif dibayar terpisah lalu aturan berubah (akan kedaluwarsa bila belum dibayar) → finalkan tetap bisa, insentif slip 0.
insert into target_kpi (periode_id, karyawan_id, ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk)
values ('11111111-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000e1', 20, 10, 5, 60, 40, 30, 20);
select public.override_realisasi('11111111-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000e1',
  '{"ec_p1":22,"ec_p2":11,"ec_gdp":5,"omset":60,"call":45,"kopi":32,"hk_aktual":20}', 'Data lapangan September');
select public.generate_insentif('11111111-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000e1');
select public.tandai_insentif_dibayar(array[pg_temp.id_insentif('11111111-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000e1')], '2026-10-20');
select public.simpan_aturan_insentif('11111111-0000-0000-0000-000000000008',
  pg_temp.aturan('ec_p1:200000:n,ec_p2:100000:n,ec_gdp:100000:n,omset:150000:n,call:0:y,kopi:0:y,hk:0:y'));
select pg_temp.cek((select total = 525000 and status_bayar = 'sudah' from insentif
                    where id = pg_temp.id_insentif('11111111-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000e1')),
  'Insentif Eka tersimpan 525.000 (aturan EC P1 175.000, sudah dibayar); aturan sekarang menghasilkan 550.000');
select public.generate_slip(10, 2026, '00000000-0000-0000-0000-0000000000e1');
select pg_temp.cek(public.finalkan_slip(array[pg_temp.id_slip('00000000-0000-0000-0000-0000000000e1', 10, 2026)]) = 1,
  'Insentif dibayar terpisah + berubah → finalkan tetap bisa');
select pg_temp.cek((select (status, insentif) = ('final'::status_slip, 0::bigint) from slip_gaji
                    where id = pg_temp.id_slip('00000000-0000-0000-0000-0000000000e1', 10, 2026))
               and 'Insentif September 2026 sudah dibayar terpisah tanggal 20 Oktober 2026'
                   = any (pg_temp.peringatan('00000000-0000-0000-0000-0000000000e1')),
  'Slip Eka final, insentif 0, peringatan dibayar terpisah');
commit;

-- Motoris: hanya slip miliknya yang dibayar; tidak bisa menulis.
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000f1';
select pg_temp.cek((select count(*) from slip_gaji) = 1
               and (select (nomor_slip, diterima, peringatan is null) = ('SLIP/2026/OKT/002', 3540225::bigint, true) from v_slip_gaji)
               and (select count(*) from periode_gaji) > 0,
  'Motoris: hanya slip dibayar miliknya (draft Januari tersembunyi), tanpa peringatan; periode gaji terbaca');
select pg_temp.harus_gagal($$select public.generate_slip(10, 2026)$$, 'Akses ditolak', 'Motoris tidak bisa generate slip');
select pg_temp.harus_gagal($$select public.tandai_slip_dibayar(array[pg_temp.id_slip('00000000-0000-0000-0000-0000000000f1', 1, 2027)])$$,
  'Akses ditolak', 'Motoris tidak bisa tandai slip dibayar');
select pg_temp.harus_gagal($$select public.info_periode_gaji(10, 2026)$$, 'Akses ditolak', 'Motoris tidak bisa membaca info periode gaji admin');
update slip_gaji set pph21 = 0 where karyawan_id = '00000000-0000-0000-0000-0000000000f1';
commit;
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000f2';
select pg_temp.cek((select count(*) from v_slip_gaji) = 1
               and (select bool_and(karyawan_id = '00000000-0000-0000-0000-0000000000f2') from slip_gaji),
  'Motoris lain hanya melihat slip miliknya');
commit;

-- 21. Laporan, cetak setoran & kunci rekap, cetak stok, rekap harian (0022)
-- "Hari ini" dipatok Jumat 5 Feb 2027 (tidak ada periode KPI Februari 2027). Senin 1 Feb 2027, Sabtu 6 Feb 2027.
-- Data: motoris Gani (…101), Hana (…102), Iwan (…103); produk uji UJF (rokok flat, isi 200), UJN (rokok non-flat,
-- isi 200, harga 25.000), UJT (rokok, hanya penambahan), UJK (Gonusa renteng), UJX (rokok nonaktif). Produk N+ = UJF.
set uji.hari_ini = '2027-02-05';
insert into auth.users (id, email, raw_app_meta_data) values
 ('00000000-0000-0000-0000-000000000101', 'gani@cws.test', '{"role":"motoris","nama":"Gani","id_karyawan":"KRY101"}'),
 ('00000000-0000-0000-0000-000000000102', 'hana@cws.test', '{"role":"motoris","nama":"Hana","id_karyawan":"KRY102"}'),
 ('00000000-0000-0000-0000-000000000103', 'iwan@cws.test', '{"role":"motoris","nama":"Iwan","id_karyawan":"KRY103"}');
insert into produk (kode, nama, nama_cetak, kategori, satuan, isi_per_bal, is_flat, flat_per_motoris, urutan, is_active) values
 ('UJF', 'UJI FLAT',     'UJI FLAT 12', 'rokok',  'bks',     200,  true,  10,   901, true),
 ('UJN', 'UJI NONFLAT',  null,          'rokok',  'bks',     200,  false, null, 902, true),
 ('UJT', 'UJI TAMBAH',   null,          'rokok',  'bks',     null, false, null, 903, true),
 ('UJK', 'UJI KOPI',     null,          'gonusa', 'renteng', null, false, null, 904, true),
 ('UJX', 'UJI NONAKTIF', null,          'rokok',  'bks',     200,  false, null, 905, false);
insert into produk_harga (produk_id, harga, berlaku_mulai)
select id, case kode when 'UJN' then 25000 when 'UJK' then 15000 else 10000 end, '2027-01-01'
from produk where kode in ('UJF', 'UJN', 'UJT', 'UJK', 'UJX');
update setting_umum set produk_nplus_id = (select id from produk where kode = 'UJF'), nama_pgl = 'Pak PGL' where id = 1;

create or replace function pg_temp.pid(p_kode text) returns uuid language sql as $$
  select id from public.produk where kode = p_kode;
$$;
-- p_items: 'KODE:ec:qty,...'
create or replace function pg_temp.rekap21(p_call int, p_items text, p_tunai bigint default 0, p_transfer bigint default 0,
                                           p_biaya bigint default 0, p_nplus int default 0)
returns jsonb language sql as $$
  select jsonb_build_object('call', p_call, 'ec_p1', 0, 'ec_p2', 0, 'nplus', p_nplus,
    'tunai_gonusa', p_tunai, 'transfer', p_transfer, 'biaya', p_biaya,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('produk_id', p.id, 'ec', split_part(x, ':', 2)::int, 'qty', split_part(x, ':', 3)::int))
      from unnest(string_to_array(nullif(p_items, ''), ',')) x
      join public.produk p on p.kode = split_part(x, ':', 1)), '[]'::jsonb));
$$;
create or replace function pg_temp.baris_stok(p_data jsonb, p_bagian text, p_kode text) returns jsonb language sql as $$
  select e from jsonb_array_elements(p_data -> p_bagian) e where e ->> 'kode' = p_kode;
$$;
create or replace function pg_temp.id_cetak_terakhir(p_tanggal date, p_jenis text) returns uuid language sql as $$
  select id from public.cetak_setoran where tanggal = p_tanggal and jenis = p_jenis order by urut desc limit 1;
$$;

-- Bon (admin): 1 Feb UJN 200 (Gani, Hana); 2 Feb UJF 10 (3 motoris, Iwan lalu diubah 0), UJN 10 (Gani, Hana),
-- UJK 4 (Gani), penambahan Gani UJF 5, UJN 5, UJT 7 (tanpa bon awal); 5 Feb UJN 50 (Gani).
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select public.generate_bon_awal('2027-02-01', jsonb_build_array(jsonb_build_object('produk_id', pg_temp.pid('UJN'), 'qty', 200)),
  array['00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000102']::uuid[]);
select public.generate_bon_awal('2027-02-02', jsonb_build_array(jsonb_build_object('produk_id', pg_temp.pid('UJF'), 'qty', 10)),
  array['00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000000103']::uuid[]);
select public.generate_bon_awal('2027-02-02', jsonb_build_array(jsonb_build_object('produk_id', pg_temp.pid('UJN'), 'qty', 10)),
  array['00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000102']::uuid[]);
select public.generate_bon_awal('2027-02-02', jsonb_build_array(jsonb_build_object('produk_id', pg_temp.pid('UJK'), 'qty', 4)),
  array['00000000-0000-0000-0000-000000000101']::uuid[]);
select public.simpan_bon_karyawan('2027-02-02', '00000000-0000-0000-0000-000000000103',
  jsonb_build_array(jsonb_build_object('produk_id', pg_temp.pid('UJF'), 'bon_awal', 0)));
select public.simpan_bon_karyawan('2027-02-02', '00000000-0000-0000-0000-000000000101', jsonb_build_array(
  jsonb_build_object('produk_id', pg_temp.pid('UJF'), 'penambahan', 5),
  jsonb_build_object('produk_id', pg_temp.pid('UJN'), 'penambahan', 5),
  jsonb_build_object('produk_id', pg_temp.pid('UJT'), 'penambahan', 7)));
select public.simpan_sisa_pembawaan('2027-02-02', jsonb_build_array(jsonb_build_object('produk_id', pg_temp.pid('UJF'), 'qty', 10)));
select public.generate_bon_awal('2027-02-05', jsonb_build_array(jsonb_build_object('produk_id', pg_temp.pid('UJN'), 'qty', 50)),
  array['00000000-0000-0000-0000-000000000101']::uuid[]);
commit;

-- Rekap lampau (fungsi inti, superuser). 1 Feb: Gani UJN 120 × 25.000 = 3.000.000 (transfer 100.000, biaya 15.000,
-- tunai Gonusa 300.000); Hana UJN 80 × 25.000 = 2.000.000 (tunai Gonusa 200.000). 2 Feb: Gani UJF 12 + N+ 3.
select public._simpan_rekap('00000000-0000-0000-0000-000000000101', '2027-02-01', pg_temp.rekap21(10, 'UJN:5:120', 300000, 100000, 15000));
select public._simpan_rekap('00000000-0000-0000-0000-000000000102', '2027-02-01', pg_temp.rekap21(8, 'UJN:4:80', 200000));
select public._simpan_rekap('00000000-0000-0000-0000-000000000101', '2027-02-02', pg_temp.rekap21(5, 'UJF:3:12', 0, 0, 0, 3));

-- Setoran (admin)
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.cek((select (r ->> 'sub_total', r ->> 'total_transfer', r ->> 'net_setoran', r ->> 'total_biaya',
                            r ->> 'jumlah_fisik', r ->> 'uang_kertas', r ->> 'total_pecahan', r ->> 'selisih_pecahan')
                         = ('5000000', '100000', '4900000', '15000', '4885000', '4883000', '4850000', '33000')
                    from (select public.pratinjau_setoran('2027-02-01', 'rokok', 2000, '{"100000": 4800000, "50000": 50000}') r) x),
  'Pratinjau setoran rokok: Sub Total 5.000.000, Net 4.900.000, Fisik 4.885.000, Kertas 4.883.000, selisih pecahan 33.000');
select pg_temp.cek(not exists (select 1 from kunci_rekap where tanggal = '2027-02-01')
               and not exists (select 1 from cetak_setoran where tanggal = '2027-02-01'),
  'Pratinjau tidak menyimpan dan tidak mengunci');
select pg_temp.cek((select (r -> 'rincian_pecahan') = '[{"nominal": 100000, "rp": 4800000, "lembar": 48}, {"nominal": 50000, "rp": 50000, "lembar": 1}]'::jsonb
                       and (r ->> 'nama_pgl') = 'Pak PGL'
                       and (r ->> 'berubah')::boolean = false
                    from (select public.catat_cetak_setoran('2027-02-01', 'rokok', 2000, '{"100000": 4800000, "50000": 50000}') r) x),
  'Cetak rokok: 100.000 → 48 lembar, 50.000 → 1 lembar; nama PGL dari setting; belum berubah');
select pg_temp.cek((select (sub_total, net_setoran, jumlah_fisik, uang_kertas, uang_logam, selisih_pecahan)
                         = (5000000::bigint, 4900000::bigint, 4885000::bigint, 4883000::bigint, 2000::bigint, 33000::bigint)
                    from cetak_setoran where tanggal = '2027-02-01' and jenis = 'rokok')
               and (select terkunci from kunci_rekap where tanggal = '2027-02-01'),
  'Cetak rokok tersimpan di riwayat (snapshot angka) dan mengunci tanggal');
select pg_temp.cek((select (e ->> 'nominal', e ->> 'transfer', e ->> 'biaya', e ->> 'ada_rekap') = ('3000000', '100000', '15000', 'true')
                    from cetak_setoran c, jsonb_array_elements(c.baris) e
                    where c.tanggal = '2027-02-01' and c.jenis = 'rokok' and e ->> 'karyawan_id' = '00000000-0000-0000-0000-000000000101')
               and (select (e ->> 'nominal', e ->> 'ada_rekap') = ('0', 'false')
                    from cetak_setoran c, jsonb_array_elements(c.baris) e
                    where c.tanggal = '2027-02-01' and c.jenis = 'rokok' and e ->> 'karyawan_id' = '00000000-0000-0000-0000-000000000103'),
  'Baris setoran: Gani 3.000.000 (transfer 100.000, biaya 15.000); Iwan belum rekap = 0');
select pg_temp.cek((select (r ->> 'sub_total', r ->> 'total_transfer', r ->> 'net_setoran', r ->> 'total_biaya', r ->> 'jumlah_fisik', r ->> 'uang_kertas')
                         = ('500000', '0', '500000', '0', '500000', '500000')
                    from (select public.catat_cetak_setoran('2027-02-01', 'kopi', 0, null) r) x),
  'Setoran kopi: Sub Total = tunai Gonusa 300.000 + 200.000; Net = Sub Total (transfer & biaya 0)');
select pg_temp.harus_gagal($$select public.pratinjau_setoran('2027-02-01', 'rokok', 0, '{"50000": 70000}')$$,
  'Pecahan 50000: Rp 70000 bukan kelipatan 50000', 'Pecahan bukan kelipatan nominal ditolak');
select pg_temp.harus_gagal($$select public.catat_cetak_setoran('2027-02-01', 'rokok', 0, '{"20000": 20000}')$$,
  'Pecahan 20000 tidak dikenal%', 'Pecahan di luar 100.000/50.000 ditolak');
select pg_temp.harus_gagal($$select public.catat_cetak_setoran('2027-02-01', 'rokok', 0, '{"100000": -100000}')$$,
  '%bilangan bulat%', 'Pecahan negatif ditolak');
select pg_temp.harus_gagal($$select public.catat_cetak_setoran('2027-02-01', 'rokok', 5000000, null)$$,
  'Uang logam melebihi%', 'Uang logam > Jumlah Fisik ditolak');
select pg_temp.harus_gagal($$select public.catat_cetak_setoran('2027-02-06', 'rokok', 0, null)$$,
  '%Sabtu/Minggu%', 'Cetak setoran hari Sabtu ditolak');
select pg_temp.harus_gagal($$select public.catat_cetak_setoran('2027-02-08', 'kopi', 0, null)$$,
  '%akan datang%', 'Cetak setoran tanggal yang akan datang ditolak');
select pg_temp.harus_gagal($$select public.catat_cetak_setoran('2027-02-01', 'gonusa', 0, null)$$,
  'Jenis setoran tidak valid', 'Jenis setoran selain rokok/kopi ditolak');
select pg_temp.cek((select count(*) from cetak_setoran where tanggal = '2027-02-01') = 2
               and (select count(*) from audit_log where tabel = 'cetak_setoran' and aksi = 'INSERT') = 2
               and exists (select 1 from audit_log where tabel = 'kunci_rekap' and record_id = '2027-02-01' and aksi = 'INSERT'),
  'Cetak gagal tidak tersimpan; cetak & kunci tercatat di audit');
commit;

-- Kunci rekap hari ini (keputusan No. 25): kopi tidak mengunci; rokok mengunci; admin tetap bisa koreksi;
-- buka kunci → motoris bisa lagi; cetak ulang mengunci lagi.
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000101';
select public.simpan_rekap_harian(pg_temp.rekap21(5, 'UJN:1:10', 50000));
commit;
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select public.catat_cetak_setoran('2027-02-05', 'kopi', 0, null);
select pg_temp.cek(public.status_kunci_rekap('2027-02-05') ->> 'terkunci' = 'false', 'Cetak kopi tidak mengunci rekap');
commit;
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000101';
select public.simpan_rekap_harian(pg_temp.rekap21(5, 'UJN:1:12', 50000));
select pg_temp.cek(public.status_kunci_rekap() ->> 'terkunci' = 'false', 'Motoris: setelah cetak kopi rekap masih bisa disimpan');
commit;
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select public.catat_cetak_setoran('2027-02-05', 'rokok', 0, null);
select pg_temp.cek((select (r ->> 'rokok_berubah')::boolean = false and (r -> 'kunci' ->> 'terkunci')::boolean
                    from (select public.info_setoran('2027-02-05') r) x),
  'Cetak rokok mengunci; info setoran: belum berubah');
commit;
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000101';
select pg_temp.harus_gagal($$select public.simpan_rekap_harian(pg_temp.rekap21(5, 'UJN:1:13', 50000))$$,
  'Setoran hari ini sudah dicetak admin, hubungi admin untuk perubahan', 'Motoris ditolak simpan rekap setelah cetak rokok');
select pg_temp.cek((public.status_kunci_rekap() ->> 'terkunci')::boolean, 'Motoris membaca status terkunci');
select pg_temp.cek((select call from rekap_harian where karyawan_id = '00000000-0000-0000-0000-000000000101'
                    and tanggal = '2027-02-05' and dihapus_pada is null) = 5
               and pg_temp.sisa('00000000-0000-0000-0000-000000000101', 'UJN', '2027-02-05') = 38,
  'Rekap motoris tetap versi sebelum dikunci (UJN 12, sisa 38)');
commit;
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select public.koreksi_rekap('00000000-0000-0000-0000-000000000101', '2027-02-05', pg_temp.rekap21(6, 'UJN:1:15', 50000), 'Salah input QTY');
select pg_temp.cek(pg_temp.sisa('00000000-0000-0000-0000-000000000101', 'UJN', '2027-02-05') = 35
               and (public.info_setoran('2027-02-05') ->> 'rokok_berubah')::boolean
               and (public.ambil_cetak_setoran(pg_temp.id_cetak_terakhir('2027-02-05', 'rokok')) ->> 'berubah')::boolean
               and not (public.ambil_cetak_setoran(pg_temp.id_cetak_terakhir('2027-02-05', 'kopi')) ->> 'berubah')::boolean,
  'Admin tetap bisa koreksi tanggal terkunci → cetakan rokok ditandai berubah (kopi tidak, tunai sama)');
select pg_temp.harus_gagal($$select public.buka_kunci_rekap('2027-02-05', ' ')$$, 'Alasan wajib%', 'Buka kunci tanpa alasan ditolak');
select public.buka_kunci_rekap('2027-02-05', 'Perlu koreksi motoris');
select pg_temp.harus_gagal($$select public.buka_kunci_rekap('2027-02-05', 'Lagi')$$, '%tidak sedang terkunci', 'Buka kunci tanggal yang tidak terkunci ditolak');
select pg_temp.cek((select (alasan, data_lama ->> 'terkunci', data_baru ->> 'terkunci') = ('Perlu koreksi motoris', 'true', 'false')
                    from audit_log where tabel = 'kunci_rekap' and record_id = '2027-02-05' and aksi = 'UPDATE'
                    order by waktu desc limit 1)
               and not (public.info_setoran('2027-02-05') ->> 'rokok_berubah')::boolean,
  'Buka kunci tercatat di audit dengan alasan; peringatan tab hanya saat terkunci');
commit;
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000101';
select public.simpan_rekap_harian(pg_temp.rekap21(7, 'UJN:2:16', 50000));
select pg_temp.cek(pg_temp.sisa('00000000-0000-0000-0000-000000000101', 'UJN', '2027-02-05') = 34, 'Setelah buka kunci motoris bisa simpan lagi');
commit;
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select public.catat_cetak_setoran('2027-02-05', 'rokok', 0, null);
select pg_temp.cek((select count(*) from cetak_setoran where tanggal = '2027-02-05' and jenis = 'rokok') = 2
               and (select (r ->> 'rokok_berubah')::boolean = false and (r -> 'kunci' ->> 'terkunci')::boolean
                       and jsonb_array_length(r -> 'riwayat') = 3
                       and (r -> 'riwayat' -> 0 ->> 'berubah')::boolean = false
                       and (r -> 'riwayat' -> 1 ->> 'berubah')::boolean
                    from (select public.info_setoran('2027-02-05') r) x),
  'Cetak ulang: riwayat bertambah (tidak ditimpa), mengunci lagi; cetakan lama tetap ditandai berubah');
select pg_temp.cek((select sub_total from cetak_setoran where id = pg_temp.id_cetak_terakhir('2027-02-05', 'rokok')) = 16 * 25000,
  'Cetak ulang memakai rekap terbaru (UJN 16 × 25.000)');
commit;
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000101';
select pg_temp.harus_gagal($$select public.simpan_rekap_harian(pg_temp.rekap21(7, 'UJN:2:17', 50000))$$,
  'Setoran hari ini sudah dicetak%', 'Setelah cetak ulang motoris ditolak lagi');
commit;

-- Uji rumus Cetak Stok lama: tandai semua motoris yang punya mutasi tanggal itu sudah rekap (keputusan No. 35 B).
create or replace function pg_temp.semua_rekap(p_tanggal date) returns void language sql as $$
  insert into public.rekap_harian (karyawan_id, tanggal)
  select distinct m.karyawan_id, m.tanggal from public.stok_mutasi m
  where m.tanggal = p_tanggal
    and not exists (select 1 from public.rekap_harian r where r.karyawan_id = m.karyawan_id and r.tanggal = m.tanggal and r.dihapus_pada is null);
$$;
-- Cetak stok 2 Feb 2027 (keputusan No. 20 & 33). Tanpa set role (temp table), klaim admin tetap dipakai is_admin().
begin;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.semua_rekap('2027-02-02');
create temp table _stok21 on commit drop as select public.data_cetak_stok('2027-02-02') as d;
select pg_temp.cek((select (e ->> 'stok_awal', e ->> 'jumlah_motoris', e ->> 'bon_awal', e ->> 'selisih_bon_awal', e ->> 'flat')
                         = ('30', '3', '20', '10', 'true')
                    from _stok21, pg_temp.baris_stok(d, 'rokok', 'UJF') e),
  'Flat: 3 motoris di-generate × 10 = Stok Awal 30 (Iwan diubah 0 tetap dihitung, penambahan 5 tidak); Σ bon awal 20, selisih 10');
select pg_temp.cek((select (e ->> 'terjual', e ->> 'nplus', e ->> 'keluar_ke_motoris', e ->> 'sisa', e ->> 'sisa_pembawaan', e ->> 'penjualan',
                            e ->> 'penjualan_rekap', e ->> 'selisih_penjualan', e ->> 'peringatan', e ->> 'label')
                         = ('12', '3', '25', '10', '10', '10', '15', '-5', 'Flat total belum diisi', 'UJI FLAT 12')
                    from _stok21, pg_temp.baris_stok(d, 'rokok', 'UJF') e),
  'Sisa = keluar 25 − terjual 12 − N+ 3 = 10; Penjualan = 30 − 10 − 10 = 10; rekap 15, selisih −5; peringatan; label nama cetak');
select pg_temp.cek((select (e ->> 'stok_awal', e ->> 'flat', e ->> 'penjualan', e ->> 'sisa')
                         = ('25', 'false', '0', '25')
                    from _stok21, pg_temp.baris_stok(d, 'rokok', 'UJN') e),
  'Non-flat: Stok Awal = bon awal 10 + 10 + penambahan 5 = 25');
select pg_temp.cek((select e ->> 'stok_awal' = '7' from _stok21, pg_temp.baris_stok(d, 'tanpa_bon_awal', 'UJT') e)
               and (select pg_temp.baris_stok(d, 'rokok', 'UJT') is null from _stok21),
  'Produk tanpa bon awal (hanya penambahan 7) di bagian bawah, Stok Awal = 7');
select pg_temp.cek((select (e ->> 'stok_awal', e ->> 'satuan') = ('4', 'renteng') and e -> 'bawaan_pecah' = 'null'::jsonb
                    from _stok21, pg_temp.baris_stok(d, 'gonusa', 'UJK') e),
  'Bagian Gonusa (renteng) terpisah, tanpa pecahan bal/slop');
select pg_temp.cek((select e -> 'bawaan_pecah' = '{"bal": 0, "slop": 3, "bks": 0}'::jsonb
                       and e -> 'sisa_pecah' = '{"bal": 0, "slop": 1, "bks": 0}'::jsonb
                    from _stok21, pg_temp.baris_stok(d, 'rokok', 'UJF') e)
               and public._pecah_bks(457, 200) = '{"bal": 2, "slop": 5, "bks": 7}'::jsonb
               and public._pecah_bks(37, null) = '{"bal": null, "slop": 3, "bks": 7}'::jsonb,
  'Tampilan bantu: 30 → 3 slop, 10 → 1 slop 0 bks; 457 (isi 200) → 2 bal 5 slop 7 bks');
select pg_temp.cek((select jsonb_array_length(d -> 'rokok') = 2 from _stok21)
               and (select jsonb_array_length(d -> 'rokok') from (select public.data_cetak_stok('2027-02-06') d) x) = 0,
  'Hanya produk yang punya bon tanggal itu; tanggal tanpa bon kosong');
commit;

-- Rekap harian 1–7 Feb 2027
begin;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
create temp table _rh21 on commit drop as select public.data_rekap_harian('2027-02-01', '2027-02-07') as d;
create temp table _rh21p on commit drop as
  select (e.p ->> 'kode') as kode, (e.n - 1)::int as idx from _rh21, jsonb_array_elements(d -> 'produk') with ordinality e(p, n);
select pg_temp.cek((select jsonb_array_length(d -> 'tanggal') = 5
                       and not exists (select 1 from jsonb_array_elements(d -> 'tanggal') t where t ->> 'tanggal' in ('2027-02-06', '2027-02-07'))
                    from _rh21),
  'Rekap harian 1–7 Feb: 5 tanggal kerja, Sabtu/Minggu dilewati');
select pg_temp.cek(exists (select 1 from _rh21p where kode = 'UJN') and not exists (select 1 from _rh21p where kode = 'UJX')
               and (select idx from _rh21p where kode = 'UJK') > (select max(idx) from _rh21p p join produk x on x.kode = p.kode where x.kategori = 'rokok'),
  'Kolom produk: produk nonaktif tidak muncul; Gonusa setelah semua rokok');
select pg_temp.cek((select (b -> 'nilai' -> (select idx from _rh21p where kode = 'UJN') ->> 'qty') = '120'
                       and (b -> 'nilai' -> (select idx from _rh21p where kode = 'UJN') ->> 'q')::numeric = 0.60
                       and (b -> 'nilai' -> (select idx from _rh21p where kode = 'UJN') ->> 'nominal') = '3000000'
                       and (b ->> 'call') = '10'
                    from _rh21, jsonb_array_elements(d -> 'tanggal') t, jsonb_array_elements(t -> 'baris') b
                    where t ->> 'tanggal' = '2027-02-01' and b ->> 'karyawan_id' = '00000000-0000-0000-0000-000000000101'),
  'Gani 1 Feb: UJN QTY 120, Q 120 ÷ 200 = 0,60, Nominal 3.000.000, Call 10');
select pg_temp.cek((select (b ->> 'ada_rekap', b ->> 'call', b -> 'nilai' -> (select idx from _rh21p where kode = 'UJN') ->> 'qty') = ('false', '0', '0')
                       and not (b -> 'nilai' -> (select idx from _rh21p where kode = 'UJK')) ? 'nominal'
                    from _rh21, jsonb_array_elements(d -> 'tanggal') t, jsonb_array_elements(t -> 'baris') b
                    where t ->> 'tanggal' = '2027-02-01' and b ->> 'karyawan_id' = '00000000-0000-0000-0000-000000000103'),
  'Motoris belum rekap tampil 0; Gonusa hanya EC & QTY');
select pg_temp.harus_gagal($$select public.data_rekap_harian('2027-01-01', '2027-03-04')$$, 'Rentang maksimal 62 hari', 'Rentang > 62 hari ditolak');
select pg_temp.harus_gagal($$select public.data_rekap_harian('2027-02-05', '2027-02-01')$$, '%sebelum tanggal mulai', 'Tanggal selesai < mulai ditolak');
commit;

-- Motoris: tidak bisa membaca riwayat cetak/kunci atau memanggil fungsi laporan admin.
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000101';
select pg_temp.cek((select count(*) from cetak_setoran) = 0 and (select count(*) from kunci_rekap) = 0,
  'Motoris tidak melihat cetak_setoran & kunci_rekap');
select pg_temp.harus_gagal($$select public.catat_cetak_setoran('2027-02-05', 'rokok', 0, null)$$, 'Akses ditolak', 'Motoris tidak bisa cetak setoran');
select pg_temp.harus_gagal($$select public.pratinjau_setoran('2027-02-05', 'rokok', 0, null)$$, 'Akses ditolak', 'Motoris tidak bisa pratinjau setoran');
select pg_temp.harus_gagal($$select public.buka_kunci_rekap('2027-02-05', 'Saya buka')$$, 'Akses ditolak', 'Motoris tidak bisa buka kunci');
select pg_temp.harus_gagal($$select public.info_setoran('2027-02-05')$$, 'Akses ditolak', 'Motoris tidak bisa membaca info setoran');
select pg_temp.harus_gagal($$select public.data_cetak_stok('2027-02-02')$$, 'Akses ditolak', 'Motoris tidak bisa membaca cetak stok');
select pg_temp.harus_gagal($$select public.data_rekap_harian('2027-02-01', '2027-02-05')$$, 'Akses ditolak', 'Motoris tidak bisa export rekap harian');
select pg_temp.harus_gagal($$insert into public.kunci_rekap (tanggal, terkunci) values ('2027-02-04', false)$$, '%row-level security%', 'Motoris tidak bisa menulis kunci_rekap');
commit;

-- 22. Arsip migrasi v1.3 (0023)
-- Indah (d9): periode Februari 2029 (insentif arsip SUDAH, dibayar lewat slip arsip Maret 2029)
-- dan Maret 2029 (insentif arsip BELUM 250.000 → dibayar lewat slip April 2029 sistem baru).
set uji.hari_ini = '2029-05-06';
insert into auth.users (id, email, raw_app_meta_data) values
 ('00000000-0000-0000-0000-0000000000d9', 'indah@cws.test', '{"role":"motoris","nama":"Indah","id_karyawan":"KRY090"}');

-- Arsip hanya bisa dibuat dari koneksi DB langsung dengan app.migrasi = 'impor'.
begin;
select set_config('app.migrasi', 'impor', true);
insert into periode_kpi (id, bulan, tahun, tgl_mulai, tgl_selesai, status) values
 ('11111111-0000-0000-0000-000000000022', 2, 2029, '2029-02-01', '2029-02-28', 'nonaktif'),
 ('11111111-0000-0000-0000-000000000023', 3, 2029, '2029-03-01', '2029-03-30', 'nonaktif');
insert into insentif (id, periode_id, karyawan_id, status_kpi, insentif_ec_p1, insentif_omset, total, sumber) values
 ('22222222-0000-0000-0000-000000000022', '11111111-0000-0000-0000-000000000022', '00000000-0000-0000-0000-0000000000d9', 'lolos', 150000, 150000, 300000, 'migrasi'),
 ('22222222-0000-0000-0000-000000000023', '11111111-0000-0000-0000-000000000023', '00000000-0000-0000-0000-0000000000d9', 'lolos', 150000, 100000, 250000, 'migrasi');
insert into slip_gaji (id, karyawan_id, bulan, tahun, insentif_id, parameter_gaji_id, hk_target, hk_aktual, hk_target_manual, hk_aktual_manual,
  gaji_pokok, uang_bensin, uang_makan, tunjangan_tetap, insentif, total_penerimaan,
  bpjs_tk, bpjs_kes, jaminan, total_potongan, diterima, status, final_pada, dibayar_pada, sumber)
values ('33333333-0000-0000-0000-000000000022', '00000000-0000-0000-0000-0000000000d9', 3, 2029, '22222222-0000-0000-0000-000000000022',
  public.parameter_gaji_untuk_bulan(3, 2029), 20, 19, true, true,
  1622727, 475000, 427500, 338636, 300000, 3163863, 71081, 23694, 100000, 194775, 2969088, 'dibayar', now(), '2029-03-30', 'migrasi');
update insentif set status_bayar = 'sudah', dibayar_pada = '2029-03-30', dibayar_lewat_slip_id = '33333333-0000-0000-0000-000000000022'
where id = '22222222-0000-0000-0000-000000000022';
commit;

select pg_temp.harus_gagal($$insert into public.insentif (periode_id, karyawan_id, status_kpi, sumber)
  values ('11111111-0000-0000-0000-000000000023', '00000000-0000-0000-0000-000000000101', 'gugur', 'migrasi')$$,
  'Insentif arsip v1.3 hanya dibuat oleh skrip migrasi', 'Insentif sumber migrasi ditolak tanpa app.migrasi');
select pg_temp.cek((select (nomor, periode_gaji_id is not null) = (1, true) from slip_gaji where id = '33333333-0000-0000-0000-000000000022'),
  'Slip arsip: periode gaji & nomor diisi trigger');

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select public.override_realisasi('11111111-0000-0000-0000-000000000023', '00000000-0000-0000-0000-0000000000d9',
  '{"ec_p1":1,"ec_p2":1,"ec_gdp":1,"omset":1,"call":1,"kopi":1,"hk_aktual":1}', 'Migrasi v1.3 – rekap tidak tersedia');
select pg_temp.harus_gagal($$update public.insentif set insentif_ec_p1 = 0, total = 150000 where id = '22222222-0000-0000-0000-000000000023'$$,
  'Insentif arsip v1.3 hanya-baca', 'Nilai insentif arsip tidak bisa diubah');
select pg_temp.harus_gagal($$select public.hapus_insentif('22222222-0000-0000-0000-000000000023', 'Coba hapus')$$,
  'Insentif arsip v1.3 hanya-baca', 'Hapus insentif arsip ditolak');
select pg_temp.harus_gagal($$select public.tandai_insentif_dibayar(array['22222222-0000-0000-0000-000000000023']::uuid[], '2029-04-30')$$,
  'Insentif arsip v1.3 hanya bisa dibayar lewat slip gaji', 'Arsip belum dibayar tidak bisa ditandai dari menu Insentif');
select pg_temp.harus_gagal($$select public.batal_dibayar('22222222-0000-0000-0000-000000000022', 'Coba batal')$$,
  '%', 'Batal dibayar insentif arsip (dibayar slip arsip) ditolak');
select pg_temp.cek((select status_bayar = 'sudah' from insentif where id = '22222222-0000-0000-0000-000000000022'),
  'Insentif arsip tetap sudah dibayar');
select pg_temp.cek((select not kedaluwarsa and sumber = 'migrasi' from v_insentif where id = '22222222-0000-0000-0000-000000000023'),
  'Insentif arsip tidak pernah kedaluwarsa (walau realisasi sekarang berbeda)');
select pg_temp.cek((select (r ->> 'dibuat', r ->> 'ditimpa', r ->> 'dilewati') = ('0', '0', '1')
                    from public.generate_insentif('11111111-0000-0000-0000-000000000023', '00000000-0000-0000-0000-0000000000d9', true) r)
               and (select total = 250000 from insentif where id = '22222222-0000-0000-0000-000000000023'),
  'Generate insentif (timpa) melewati arsip, nilai arsip tetap');
select pg_temp.harus_gagal($$update public.slip_gaji set pph21 = 1 where id = '33333333-0000-0000-0000-000000000022'$$,
  'Slip arsip v1.3 hanya-baca%', 'Slip arsip tidak bisa diubah');
select pg_temp.harus_gagal($$select public.simpan_pdf_slip('33333333-0000-0000-0000-000000000022', 'x/y.pdf')$$,
  '%', 'PDF slip arsip ditolak');
select pg_temp.harus_gagal($$select public.hapus_slip('33333333-0000-0000-0000-000000000022', 'Coba hapus')$$,
  '%', 'Hapus slip arsip ditolak');
select pg_temp.cek((select peringatan = '{}' and sumber = 'migrasi' from v_slip_gaji where id = '33333333-0000-0000-0000-000000000022'),
  'Slip arsip tanpa peringatan (HK rekap berbeda tidak dilaporkan)');
select pg_temp.cek((select (r ->> 'dibuat', r ->> 'dilewati') = ('0', '1') from public.generate_slip(3, 2029, '00000000-0000-0000-0000-0000000000d9') r),
  'Generate slip melewati slip arsip');

-- Slip April 2029 sistem baru memakai insentif arsip Maret (nilai arsip, tidak dihitung ulang).
select public.generate_slip(4, 2029, '00000000-0000-0000-0000-0000000000d9');
select pg_temp.cek((select (insentif_id, insentif, sumber) = ('22222222-0000-0000-0000-000000000023'::uuid, 250000::bigint, 'sistem')
                    from slip_gaji where karyawan_id = '00000000-0000-0000-0000-0000000000d9' and bulan = 4 and tahun = 2029),
  'Slip April sistem memakai insentif arsip Maret 250.000');
select public.finalkan_slip(array[pg_temp.id_slip('00000000-0000-0000-0000-0000000000d9', 4, 2029)]);
select public.tandai_slip_dibayar(array[pg_temp.id_slip('00000000-0000-0000-0000-0000000000d9', 4, 2029)], '2029-04-30');
select pg_temp.cek((select (status_bayar, dibayar_pada, dibayar_lewat_slip_id)
                           = ('sudah'::status_bayar, '2029-04-30'::date, pg_temp.id_slip('00000000-0000-0000-0000-0000000000d9', 4, 2029))
                    from insentif where id = '22222222-0000-0000-0000-000000000023'),
  'Tandai slip dibayar menandai insentif arsip sudah (lewat slip)');
select public.batal_slip_dibayar(pg_temp.id_slip('00000000-0000-0000-0000-0000000000d9', 4, 2029), 'Salah tanggal');
select pg_temp.cek((select (status_bayar, dibayar_lewat_slip_id is null) = ('belum'::status_bayar, true)
                    from insentif where id = '22222222-0000-0000-0000-000000000023'),
  'Batal slip dibayar mengembalikan insentif arsip ke belum');
commit;

-- Pintas 'hapus' (hapus_migrasi.sql): arsip bisa dihapus dari koneksi langsung.
begin;
select set_config('app.migrasi', 'hapus', true);
update insentif set status_bayar = 'belum', dibayar_pada = null, dibayar_lewat_slip_id = null where id = '22222222-0000-0000-0000-000000000022';
delete from slip_gaji where id = '33333333-0000-0000-0000-000000000022';
delete from insentif where id = '22222222-0000-0000-0000-000000000022';
select pg_temp.cek(not exists (select 1 from slip_gaji where id = '33333333-0000-0000-0000-000000000022')
               and not exists (select 1 from insentif where id = '22222222-0000-0000-0000-000000000022'),
  'Pintas hapus migrasi: slip & insentif arsip terhapus');
rollback;
select pg_temp.harus_gagal($$delete from public.slip_gaji where id = '33333333-0000-0000-0000-000000000022'$$,
  'Slip arsip v1.3 hanya-baca%', 'Tanpa pintas: slip arsip tidak bisa dihapus');
set uji.hari_ini = '2026-11-06';

-- 23. Flat total gudang (0024, keputusan No. 32)
-- Tanggal: Senin 4 Mar 2030 s.d. Jumat 8 Mar 2030 (tanpa periode KPI). Motoris: 7 orang (…201–…207).
-- Produk seed: AR (ARMOR), KT (KEMBANG TEBU), DSP (D SUPER), SC (SCORPION), APL (76 APEL) flat; LBD (LA BOLD) non-flat.
set uji.hari_ini = '2030-03-04';
insert into auth.users (id, email, raw_app_meta_data)
select ('00000000-0000-0000-0000-000000000' || (200 + n))::uuid, 'flat' || n || '@cws.test',
       jsonb_build_object('role', 'motoris', 'nama', 'Flat ' || n, 'id_karyawan', 'KRY2' || lpad(n::text, 2, '0'))
from generate_series(1, 7) n;

create or replace function pg_temp.mot(p_n int) returns uuid language sql as $$
  select ('00000000-0000-0000-0000-000000000' || (200 + p_n))::uuid;
$$;
create or replace function pg_temp.mot_semua(p_jumlah int default 7) returns uuid[] language sql as $$
  select array_agg(pg_temp.mot(n) order by n) from generate_series(1, p_jumlah) n;
$$;
create or replace function pg_temp.item23(p_kode text, p_qty int, p_flat jsonb default null) returns jsonb language sql as $$
  select jsonb_build_object('produk_id', pg_temp.pid(p_kode), 'qty', p_qty)
         || case when p_flat is null then '{}'::jsonb else jsonb_build_object('flat_total', p_flat) end;
$$;
create or replace function pg_temp.tambah23(p_tanggal date, p_n int, p_kode text, p_qty int) returns void language sql as $$
  select public.simpan_bon_karyawan(p_tanggal, pg_temp.mot(p_n),
    jsonb_build_array(jsonb_build_object('produk_id', pg_temp.pid(p_kode), 'penambahan', p_qty)));
$$;
create or replace function pg_temp.jual23(p_tanggal date, p_n int, p_kode text, p_qty int) returns void language sql as $$
  insert into public.stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty)
  values (pg_temp.mot(p_n), pg_temp.pid(p_kode), p_tanggal, 'terjual', -p_qty);
$$;
create or replace function pg_temp.flat23(p_tanggal date, p_kode text) returns integer language sql as $$
  select flat_total from public.bon_stok_harian where tanggal = p_tanggal and produk_id = pg_temp.pid(p_kode);
$$;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';

-- ARMOR: flat total 500, bon 30 × 7 = 210, penambahan 20, terjual 180.
-- TEBU: flat total 100, bon 0, penambahan 60, terjual 55. D SUPER: bon 30 × 5, tanpa flat total, penambahan 10.
select public.generate_bon_awal('2030-03-04',
  jsonb_build_array(pg_temp.item23('AR', 30, '500'), pg_temp.item23('KT', 0, '100')), pg_temp.mot_semua());
select public.generate_bon_awal('2030-03-04', jsonb_build_array(pg_temp.item23('DSP', 30)), pg_temp.mot_semua(5));
select pg_temp.tambah23('2030-03-04', 1, 'AR', 20);
select pg_temp.tambah23('2030-03-04', 1, 'KT', 40);
select pg_temp.tambah23('2030-03-04', 2, 'KT', 20);
select pg_temp.tambah23('2030-03-04', 1, 'DSP', 10);
select pg_temp.jual23('2030-03-04', n, 'AR', case when n = 1 then 50 when n <= 5 then 30 else 10 end) from generate_series(1, 6) n;
select pg_temp.jual23('2030-03-04', 1, 'KT', 40);
select pg_temp.jual23('2030-03-04', 2, 'KT', 15);

select pg_temp.cek((select count(*) = 0 from public.stok_mutasi
                    where tanggal = '2030-03-04' and produk_id = pg_temp.pid('KT') and jenis = 'bon_awal'),
  'TEBU qty 0 + flat total: tanpa baris bon_awal');
select pg_temp.cek((select (qty_per_motoris, flat_total) = (0, 100) from public.bon_stok_harian
                    where tanggal = '2030-03-04' and produk_id = pg_temp.pid('KT')),
  'TEBU qty 0 + flat total: baris bon_stok_harian tetap dibuat');
select pg_temp.cek((select count(*) = 2 from public.stok_mutasi
                    where tanggal = '2030-03-04' and produk_id = pg_temp.pid('KT') and jenis = 'penambahan'),
  'Penambahan TEBU tanpa bon awal tetap diizinkan (keputusan No. 20)');

-- Temp table tidak bisa dibuat sebagai authenticated.
reset role;
select pg_temp.semua_rekap('2030-03-04');
create temp table _stok23a on commit drop as select public.data_cetak_stok('2030-03-04') as d;
grant select on _stok23a to authenticated;
set local role authenticated;
select pg_temp.cek((select (e ->> 'flat_total', e ->> 'stok_awal', e ->> 'penjualan', e ->> 'sisa',
                            e ->> 'keluar_ke_motoris', e ->> 'penjualan_rekap', e ->> 'selisih_penjualan')
                         = ('500', '500', '450', '50', '230', '180', '270')
                       and e -> 'peringatan' = 'null'::jsonb
                       and not (e ? 'sisa_di_pgl') and not (e ? 'lebih_flat_total')
                    from _stok23a, pg_temp.baris_stok(d, 'rokok', 'AR') e),
  'ARMOR 500, bon 210, tambah 20, terjual 180: Sisa 50, Penjualan 450, rekap 180, selisih +270 (flat belum keluar)');
select pg_temp.cek((select (e ->> 'flat_total', e ->> 'stok_awal', e ->> 'penjualan', e ->> 'sisa',
                            e ->> 'keluar_ke_motoris', e ->> 'selisih_penjualan', e ->> 'jumlah_motoris')
                         = ('100', '100', '95', '5', '60', '40', '0')
                    from _stok23a, pg_temp.baris_stok(d, 'rokok', 'KT') e)
               and (select pg_temp.baris_stok(d, 'tanpa_bon_awal', 'KT') is null from _stok23a),
  'TEBU 100, bon 0, tambah 60, terjual 55: bagian utama, Sisa 5, Penjualan 95, selisih +40');
select pg_temp.cek((select (e ->> 'stok_awal', e ->> 'jumlah_motoris', e ->> 'flat', e ->> 'selisih_bon_awal', e ->> 'keluar_ke_motoris', e ->> 'sisa', e ->> 'penjualan')
                         = ('150', '5', 'true', '0', '160', '160', '-10')
                       and e -> 'flat_total' = 'null'::jsonb
                    from _stok23a, pg_temp.baris_stok(d, 'rokok', 'DSP') e),
  'D SUPER tanpa flat total: Stok Awal 30 × 5 (penambahan tidak dihitung); Sisa 160 tetap menghitung penambahan, Penjualan −10');

-- Keluar melebihi flat total.
select public.generate_bon_awal('2030-03-05',
  jsonb_build_array(pg_temp.item23('AR', 30, '500'), pg_temp.item23('KT', 0, '100')), pg_temp.mot_semua());
select pg_temp.tambah23('2030-03-05', 1, 'AR', 330);
select pg_temp.tambah23('2030-03-05', 1, 'KT', 120);
-- Temp table tidak bisa dibuat sebagai authenticated.
reset role;
select pg_temp.semua_rekap('2030-03-05');
create temp table _stok23b on commit drop as select public.data_cetak_stok('2030-03-05') as d;
grant select on _stok23b to authenticated;
set local role authenticated;
select pg_temp.cek((select (e ->> 'stok_awal', e ->> 'keluar_ke_motoris', e ->> 'sisa', e ->> 'penjualan') = ('500', '540', '540', '-40')
                    from _stok23b, pg_temp.baris_stok(d, 'rokok', 'AR') e),
  'ARMOR 500, bon 210, tambah 330: keluar 540, Stok Awal tetap 500, Penjualan −40');
select pg_temp.cek((select (e ->> 'stok_awal', e ->> 'keluar_ke_motoris', e ->> 'sisa', e ->> 'penjualan') = ('100', '120', '120', '-20')
                    from _stok23b, pg_temp.baris_stok(d, 'rokok', 'KT') e),
  'TEBU 100, bon 0, tambah 120: Stok Awal tetap 100, Penjualan −20');

-- Generate ulang tidak menimpa; bawaan hanya saat baris dibuat; kirim eksplisit menimpa.
select public.ubah_flat_total('2030-03-05', pg_temp.pid('AR'), 450);
select pg_temp.cek((select (r ->> 'dibuat', r ->> 'dilewati') = ('0', '7')
                    from public.generate_bon_awal('2030-03-05', jsonb_build_array(pg_temp.item23('AR', 25)), pg_temp.mot_semua()) r)
               and pg_temp.flat23('2030-03-05', 'AR') = 450
               and (select qty_per_motoris = 30 from public.bon_stok_harian where tanggal = '2030-03-05' and produk_id = pg_temp.pid('AR')),
  'Generate ulang tanpa flat_total: flat total & qty per motoris tidak berubah');
update public.produk set flat_total_gudang = 600 where kode = 'AR';
select pg_temp.cek(pg_temp.flat23('2030-03-05', 'AR') = 450, 'Mengubah bawaan tidak mengubah hari yang sudah ada');
select public.generate_bon_awal('2030-03-05', jsonb_build_array(pg_temp.item23('AR', 25)), pg_temp.mot_semua());
select pg_temp.cek(pg_temp.flat23('2030-03-05', 'AR') = 450, 'Generate ulang tidak memakai bawaan untuk baris yang sudah ada');
select public.generate_bon_awal('2030-03-06', jsonb_build_array(pg_temp.item23('AR', 30)), pg_temp.mot_semua());
select pg_temp.cek(pg_temp.flat23('2030-03-06', 'AR') = 600, 'Baris baru tanpa flat_total memakai bawaan produk');
select public.generate_bon_awal('2030-03-06', jsonb_build_array(pg_temp.item23('AR', 30, '700')), pg_temp.mot_semua());
select pg_temp.cek(pg_temp.flat23('2030-03-06', 'AR') = 700, 'flat_total eksplisit menimpa');
select public.generate_bon_awal('2030-03-06', jsonb_build_array(pg_temp.item23('AR', 30, 'null')), pg_temp.mot_semua());
select pg_temp.cek(pg_temp.flat23('2030-03-06', 'AR') is null, 'flat_total null eksplisit mengosongkan');
select public.generate_bon_awal('2030-03-06', jsonb_build_array(pg_temp.item23('AR', 30)), pg_temp.mot_semua());
select pg_temp.cek(pg_temp.flat23('2030-03-06', 'AR') is null, 'Yang sengaja dikosongkan tidak terisi lagi oleh bawaan');
-- Temp table tidak bisa dibuat sebagai authenticated.
reset role;
select pg_temp.semua_rekap('2030-03-06');
create temp table _stok23c on commit drop as select public.data_cetak_stok('2030-03-06') as d;
grant select on _stok23c to authenticated;
set local role authenticated;
select pg_temp.cek((select e ->> 'stok_awal' = '210' from _stok23c, pg_temp.baris_stok(d, 'rokok', 'AR') e),
  'Flat total dikosongkan → aturan lama 30 × 7');
update public.produk set flat_total_gudang = null where kode = 'AR';

-- Qty 0 tanpa flat total tetap aturan lama (baris bon awal 0); qty kosong hanya boleh bila ada flat total.
select public.generate_bon_awal('2030-03-07', jsonb_build_array(pg_temp.item23('DSP', 0)), pg_temp.mot_semua(1));
select pg_temp.cek((select count(*) = 1 from public.stok_mutasi
                    where tanggal = '2030-03-07' and produk_id = pg_temp.pid('DSP') and jenis = 'bon_awal' and qty = 0),
  'Qty 0 tanpa flat total: baris bon awal 0 tetap dibuat (aturan lama)');
select pg_temp.harus_gagal($$select public.generate_bon_awal('2030-03-07',
    jsonb_build_array(jsonb_build_object('produk_id', pg_temp.pid('AR'))), pg_temp.mot_semua(1))$$,
  '%jumlah wajib diisi', 'Qty kosong tanpa flat total ditolak');
select public.generate_bon_awal('2030-03-07',
  jsonb_build_array(jsonb_build_object('produk_id', pg_temp.pid('KT'), 'flat_total', 80)), pg_temp.mot_semua(1));
select pg_temp.cek(pg_temp.flat23('2030-03-07', 'KT') = 80
               and not exists (select 1 from public.stok_mutasi where tanggal = '2030-03-07' and produk_id = pg_temp.pid('KT')),
  'Qty kosong + flat total: tanpa baris bon awal');
select pg_temp.harus_gagal($$select public.generate_bon_awal('2030-03-07', jsonb_build_array(pg_temp.item23('LBD', 10, '100')), pg_temp.mot_semua(1))$$,
  '%hanya untuk produk flat', 'Flat total produk non-flat ditolak saat generate');

-- ubah_flat_total: baris dibuat bila belum ada, tanpa mutasi tetap muncul, null → aturan lama.
select public.ubah_flat_total('2030-03-08', pg_temp.pid('SC'), 90);
-- Temp table tidak bisa dibuat sebagai authenticated.
reset role;
select pg_temp.semua_rekap('2030-03-08');
create temp table _stok23d on commit drop as select public.data_cetak_stok('2030-03-08') as d;
grant select on _stok23d to authenticated;
set local role authenticated;
select pg_temp.cek((select (e ->> 'stok_awal', e ->> 'sisa', e ->> 'keluar_ke_motoris', e ->> 'penjualan', e ->> 'selisih_penjualan') = ('90', '0', '0', '90', '90')
                    from _stok23d, pg_temp.baris_stok(d, 'rokok', 'SC') e),
  'Flat total tanpa mutasi: muncul di bagian utama, Stok Awal 90, Sisa 0, Penjualan 90, selisih +90');
select public.ubah_flat_total('2030-03-08', pg_temp.pid('SC'), 90);
select pg_temp.cek((select count(*) = 1 from public.audit_log
                    where tabel = 'bon_stok_harian' and record_id = '2030-03-08:' || pg_temp.pid('SC')),
  'Ubah ke nilai yang sama tidak menambah audit');
select public.ubah_flat_total('2030-03-08', pg_temp.pid('SC'), 95);
select pg_temp.cek((select (data_lama ->> 'flat_total', data_baru ->> 'flat_total', oleh) = ('90', '95', '00000000-0000-0000-0000-0000000000a1'::uuid)
                    from public.audit_log
                    where tabel = 'bon_stok_harian' and record_id = '2030-03-08:' || pg_temp.pid('SC') and aksi = 'UPDATE'),
  'ubah_flat_total tercatat di audit dengan pelaku');
select public.ubah_flat_total('2030-03-08', pg_temp.pid('SC'), null);
select pg_temp.cek(pg_temp.flat23('2030-03-08', 'SC') is null
               and (select pg_temp.baris_stok(public.data_cetak_stok('2030-03-08'), 'rokok', 'SC') is null),
  'Null = aturan lama; produk tanpa mutasi tidak muncul lagi');
select pg_temp.tambah23('2030-03-08', 1, 'SC', 7);
select pg_temp.cek((select e ->> 'stok_awal' = '7' from pg_temp.baris_stok(public.data_cetak_stok('2030-03-08'), 'tanpa_bon_awal', 'SC') e),
  'Tanpa flat total & hanya penambahan: tetap bagian bawah');
select public.ubah_flat_total('2030-03-08', pg_temp.pid('APL'), null);
select pg_temp.cek(not exists (select 1 from public.bon_stok_harian where tanggal = '2030-03-08' and produk_id = pg_temp.pid('APL')),
  'Null tanpa baris: tidak membuat baris');
select pg_temp.harus_gagal($$select public.ubah_flat_total('2030-03-09', pg_temp.pid('AR'), 100)$$,
  '%Sabtu/Minggu%', 'ubah_flat_total Sabtu ditolak');
select pg_temp.harus_gagal($$select public.ubah_flat_total('2030-03-08', pg_temp.pid('LBD'), 100)$$,
  '%hanya untuk produk flat', 'ubah_flat_total produk non-flat ditolak');
select pg_temp.harus_gagal($$select public.ubah_flat_total('2030-03-08', pg_temp.pid('AR'), -1)$$,
  '%0–1.000.000', 'ubah_flat_total negatif ditolak');
commit;

-- Periode ditutup.
insert into periode_kpi (id, bulan, tahun, tgl_mulai, tgl_selesai, status)
values ('11111111-0000-0000-0000-000000000030', 4, 2030, '2030-04-01', '2030-04-30', 'ditutup');
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.harus_gagal($$select public.ubah_flat_total('2030-04-01', pg_temp.pid('AR'), 100)$$,
  '%sudah ditutup%', 'ubah_flat_total periode ditutup ditolak');
select pg_temp.harus_gagal($$select public.generate_bon_awal('2030-04-01', jsonb_build_array(pg_temp.item23('KT', 0, '100')), pg_temp.mot_semua(1))$$,
  '%sudah ditutup%', 'Generate flat total periode ditutup ditolak');
commit;

-- Motoris.
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000201';
select pg_temp.harus_gagal($$select public.ubah_flat_total('2030-03-08', pg_temp.pid('AR'), 100)$$,
  'Akses ditolak', 'Motoris tidak bisa memanggil ubah_flat_total');
commit;

-- Constraint produk & hak akses fungsi.
select pg_temp.harus_gagal($$update public.produk set flat_total_gudang = 10 where kode = 'LBD'$$,
  '%produk_flat_total_gudang_flat%', 'flat_total_gudang produk non-flat ditolak');
select pg_temp.harus_gagal($$update public.produk set flat_total_gudang = -1 where kode = 'AR'$$,
  '%produk_flat_total_gudang_valid%', 'flat_total_gudang negatif ditolak');
begin;
update public.produk set flat_total_gudang = 10 where kode = 'SC';
update public.produk set is_flat = false, flat_total_gudang = null where kode = 'SC';
select pg_temp.cek((select not is_flat and flat_total_gudang is null from public.produk where kode = 'SC'),
  'Mematikan flat sekaligus mengosongkan flat_total_gudang diterima');
rollback;
select pg_temp.cek((select flat_total_gudang is null from public.v_produk_harga_berlaku where kode = 'AR'),
  'View produk memuat flat_total_gudang');

select pg_temp.cek((select count(*) = 1 from pg_proc where proname = 'tambah_produk' and pronamespace = 'public'::regnamespace),
  'tambah_produk: signature lama sudah di-drop');
select pg_temp.cek(
  (select has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')
   from pg_proc p where p.proname = 'tambah_produk' and p.pronamespace = 'public'::regnamespace),
  'tambah_produk: grant authenticated, tanpa anon');
select pg_temp.cek(
  (select has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')
      and p.prosecdef and p.proconfig @> array['search_path=""']
   from pg_proc p where p.proname = 'ubah_flat_total' and p.pronamespace = 'public'::regnamespace),
  'ubah_flat_total: security definer, search_path kosong, grant authenticated, tanpa anon');
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.cek((select flat_total_gudang = 250 from public.tambah_produk(
    p_kategori => 'rokok', p_kode => 'UJFT', p_nama => 'UJI FLAT TOTAL', p_nama_cetak => null, p_sub_kategori => null,
    p_satuan => 'bks', p_isi_per_bal => null, p_is_flat => true, p_flat_per_motoris => 0, p_peran_kpi => null,
    p_urutan => 0, p_harga => 10000, p_berlaku_mulai => '2030-01-01', p_flat_total_gudang => 250)),
  'tambah_produk menyimpan flat_total_gudang');
rollback;
set uji.hari_ini = '2026-11-06';

-- 24. Rumus Cetak Stok (0025, keputusan No. 33)
-- Tanggal: Senin 11 & Selasa 12 Mar 2030 (tanpa periode KPI). Motoris & helper dari bagian 23.
set uji.hari_ini = '2030-03-11';
create or replace function pg_temp.bawa24(p_tanggal date, p_kode text, p_qty int) returns integer language sql as $$
  select public.simpan_sisa_pembawaan(p_tanggal, jsonb_build_array(jsonb_build_object('produk_id', pg_temp.pid(p_kode), 'qty', p_qty)));
$$;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';

-- Contoh admin. D SUPER: flat 270, keluar 210 + 90 = 300, terjual 280, pembawaan 10.
select public.generate_bon_awal('2030-03-11', jsonb_build_array(pg_temp.item23('DSP', 30, '270')), pg_temp.mot_semua());
select pg_temp.tambah23('2030-03-11', 1, 'DSP', 90);
select pg_temp.jual23('2030-03-11', n, 'DSP', case when n = 1 then 100 else 30 end) from generate_series(1, 7) n;
select pg_temp.bawa24('2030-03-11', 'DSP', 10);
-- D COKLAT: flat 700, keluar 100 × 7 = 700, terjual 670, pembawaan 10.
select public.generate_bon_awal('2030-03-11', jsonb_build_array(pg_temp.item23('DCK', 100, '700')), pg_temp.mot_semua());
select pg_temp.jual23('2030-03-11', n, 'DCK', case when n = 1 then 70 else 100 end) from generate_series(1, 7) n;
select pg_temp.bawa24('2030-03-11', 'DCK', 10);
-- ARMOR: flat 500, keluar 210 + 390 = 600, terjual 590, pembawaan 10.
select public.generate_bon_awal('2030-03-11', jsonb_build_array(pg_temp.item23('AR', 30, '500')), pg_temp.mot_semua());
select pg_temp.tambah23('2030-03-11', 1, 'AR', 390);
select pg_temp.jual23('2030-03-11', n, 'AR', case when n = 1 then 410 else 30 end) from generate_series(1, 7) n;
select pg_temp.bawa24('2030-03-11', 'AR', 10);
-- Flat tanpa flat total: SCORPION 20 × 3, tambah 5, terjual 5. Hanya penambahan: 76 APEL 7.
select public.generate_bon_awal('2030-03-11', jsonb_build_array(pg_temp.item23('SC', 20)), pg_temp.mot_semua(3));
select pg_temp.tambah23('2030-03-11', 1, 'SC', 5);
select pg_temp.jual23('2030-03-11', 1, 'SC', 5);
select pg_temp.tambah23('2030-03-11', 1, 'APL', 7);
-- Non-flat: LA BOLD 15 × 2, terjual 12; 12 Mar sama dengan pembawaan 5.
select public.generate_bon_awal('2030-03-11', jsonb_build_array(pg_temp.item23('LBD', 15)), pg_temp.mot_semua(2));
select pg_temp.jual23('2030-03-11', 1, 'LBD', 12);
select public.generate_bon_awal('2030-03-12', jsonb_build_array(pg_temp.item23('LBD', 15)), pg_temp.mot_semua(2));
select pg_temp.jual23('2030-03-12', 1, 'LBD', 12);
select pg_temp.bawa24('2030-03-12', 'LBD', 5);

-- Temp table tidak bisa dibuat sebagai authenticated.
reset role;
select pg_temp.semua_rekap('2030-03-11');
create temp table _stok24a on commit drop as select public.data_cetak_stok('2030-03-11') as d;
select pg_temp.semua_rekap('2030-03-12');
create temp table _stok24b on commit drop as select public.data_cetak_stok('2030-03-12') as d;
grant select on _stok24a, _stok24b to authenticated;
set local role authenticated;

select pg_temp.cek((select (e ->> 'stok_awal', e ->> 'keluar_ke_motoris', e ->> 'terjual', e ->> 'sisa_pembawaan', e ->> 'sisa',
                            e ->> 'penjualan', e ->> 'penjualan_rekap', e ->> 'selisih_penjualan')
                         = ('270', '300', '280', '10', '20', '240', '280', '-40')
                       and e -> 'peringatan' = 'null'::jsonb
                    from _stok24a, pg_temp.baris_stok(d, 'rokok', 'DSP') e),
  'D SUPER flat 270, keluar 300, terjual 280, pembawaan 10: Sisa 20, Penjualan 240, rekap 280, selisih −40');
select pg_temp.cek((select (e ->> 'stok_awal', e ->> 'keluar_ke_motoris', e ->> 'terjual', e ->> 'sisa_pembawaan', e ->> 'sisa',
                            e ->> 'penjualan', e ->> 'penjualan_rekap', e ->> 'selisih_penjualan')
                         = ('700', '700', '670', '10', '30', '660', '670', '-10')
                    from _stok24a, pg_temp.baris_stok(d, 'rokok', 'DCK') e),
  'D COKLAT flat 700, keluar 700, terjual 670, pembawaan 10: Sisa 30, Penjualan 660');
select pg_temp.cek((select (e ->> 'stok_awal', e ->> 'keluar_ke_motoris', e ->> 'terjual', e ->> 'sisa_pembawaan', e ->> 'sisa',
                            e ->> 'penjualan', e ->> 'penjualan_rekap', e ->> 'selisih_penjualan')
                         = ('500', '600', '590', '10', '10', '480', '590', '-110')
                    from _stok24a, pg_temp.baris_stok(d, 'rokok', 'AR') e),
  'ARMOR flat 500, keluar 600, terjual 590, pembawaan 10: Sisa 10, Penjualan 480');
select pg_temp.cek((select (e ->> 'stok_awal', e ->> 'jumlah_motoris', e ->> 'keluar_ke_motoris', e ->> 'sisa', e ->> 'penjualan', e ->> 'selisih_penjualan', e ->> 'peringatan')
                         = ('60', '3', '65', '60', '0', '-5', 'Flat total belum diisi')
                    from _stok24a, pg_temp.baris_stok(d, 'rokok', 'SC') e),
  'Flat tanpa flat total: Stok Awal 20 × 3 motoris, peringatan');
select pg_temp.cek((select (e ->> 'stok_awal', e ->> 'sisa', e ->> 'penjualan', e ->> 'peringatan') = ('7', '7', '0', 'Flat total belum diisi')
                    from _stok24a, pg_temp.baris_stok(d, 'tanpa_bon_awal', 'APL') e),
  'Flat tanpa flat total & tanpa bon awal: bagian bawah, Stok Awal = keluar, peringatan');
select pg_temp.cek((select (e ->> 'stok_awal', e ->> 'flat', e ->> 'sisa', e ->> 'penjualan', e ->> 'selisih_penjualan') = ('30', 'false', '18', '12', '0')
                       and e -> 'peringatan' = 'null'::jsonb
                    from _stok24a, pg_temp.baris_stok(d, 'rokok', 'LBD') e),
  'Non-flat, pembawaan 0: Stok Awal = keluar 30, Penjualan = terjual 12, tanpa peringatan');
select pg_temp.cek((select (e ->> 'stok_awal', e ->> 'sisa', e ->> 'sisa_pembawaan', e ->> 'penjualan', e ->> 'penjualan_rekap', e ->> 'selisih_penjualan')
                         = ('30', '18', '5', '7', '12', '-5')
                    from _stok24b, pg_temp.baris_stok(d, 'rokok', 'LBD') e),
  'Non-flat, pembawaan 5: Penjualan = 30 − 18 − 5 = 7, selisih −5');
select pg_temp.cek((select bool_and((e ->> 'stok_awal')::int = (e ->> 'penjualan')::int + (e ->> 'sisa')::int + (e ->> 'sisa_pembawaan')::int)
                       and bool_and((e ->> 'sisa')::int = (select coalesce(sum(v.sisa), 0) from public.v_stok_harian v
                                                           where v.tanggal = '2030-03-11' and v.produk_id = (e ->> 'produk_id')::uuid))
                    from _stok24a, jsonb_array_elements((d -> 'rokok') || (d -> 'gonusa') || (d -> 'tanpa_bon_awal')) e),
  'Semua baris: Stok Awal = Penjualan + Sisa + Sisa Pembawaan; Sisa = Σ sisa v_stok_harian');
commit;
set uji.hari_ini = '2026-11-06';

-- 25. Tabel penambahan: set_penambahan (0026, keputusan No. 34)
-- Tanggal: Senin 18 Mar 2030 (tanpa periode KPI), Sabtu 23 & Minggu 24 Mar 2030, Senin 1 Apr 2030 (periode ditutup).
-- Motoris & helper dari bagian 23.
set uji.hari_ini = '2030-03-18';
create or replace function pg_temp.set25(p_n int, p_kode text, p_qty int, p_tanggal date default '2030-03-18') returns jsonb language sql as $$
  select public.set_penambahan(pg_temp.mot(p_n), pg_temp.pid(p_kode), p_tanggal, p_qty);
$$;
create or replace function pg_temp.baris25(p_n int, p_kode text, p_tanggal date default '2030-03-18') returns table (jumlah bigint, total bigint) language sql as $$
  select count(*), coalesce(sum(qty), 0) from public.stok_mutasi
  where karyawan_id = pg_temp.mot(p_n) and produk_id = pg_temp.pid(p_kode) and tanggal = p_tanggal and jenis = 'penambahan';
$$;
create or replace function pg_temp.audit25(p_aksi text, p_n int, p_kode text) returns bigint language sql as $$
  select count(*) from public.audit_log
  where tabel = 'stok_mutasi' and aksi = p_aksi and oleh = '00000000-0000-0000-0000-0000000000a1'
    and coalesce(data_lama, data_baru) ->> 'jenis' = 'penambahan'
    and coalesce(data_lama, data_baru) ->> 'tanggal' = '2030-03-18'
    and coalesce(data_lama, data_baru) ->> 'karyawan_id' = pg_temp.mot(p_n)::text
    and coalesce(data_lama, data_baru) ->> 'produk_id' = pg_temp.pid(p_kode)::text;
$$;

select pg_temp.cek(
  (select has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')
      and p.prosecdef and p.proconfig @> array['search_path=""']
   from pg_proc p where p.proname = 'set_penambahan' and p.pronamespace = 'public'::regnamespace),
  'set_penambahan: security definer, search_path kosong, grant authenticated, tanpa anon');

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';

select public.generate_bon_awal('2030-03-18', jsonb_build_array(pg_temp.item23('DSP', 30, '210')), pg_temp.mot_semua(5));

-- Nilai absolut, bukan ditambahkan.
select pg_temp.cek((pg_temp.set25(1, 'DSP', 10) ->> 'penambahan') = '10', 'Set 10: penambahan 10');
select pg_temp.cek((select (jumlah, total) = (1::bigint, 10::bigint) from pg_temp.baris25(1, 'DSP')), 'Set 10: satu baris qty 10');
select pg_temp.cek(pg_temp.audit25('UPDATE', 1, 'DSP') = 0, 'Input pertama tidak masuk audit_log (keputusan No. 19)');
select pg_temp.cek((select dibuat_oleh = '00000000-0000-0000-0000-0000000000a1' from public.stok_mutasi
                    where karyawan_id = pg_temp.mot(1) and produk_id = pg_temp.pid('DSP') and tanggal = '2030-03-18' and jenis = 'penambahan'),
  'Input pertama membawa dibuat_oleh admin');
select pg_temp.cek((pg_temp.set25(1, 'DSP', 15) ->> 'sisa') = '45', 'Ubah 15: sisa = 30 + 15');
select pg_temp.cek((select (jumlah, total) = (1::bigint, 15::bigint) from pg_temp.baris25(1, 'DSP')), 'Ubah 15: total 15 (bukan 25), tetap satu baris');
select pg_temp.cek(pg_temp.audit25('UPDATE', 1, 'DSP') = 1, 'Ubah 15 tercatat di audit_log');
select pg_temp.set25(1, 'DSP', 15);
select pg_temp.cek(pg_temp.audit25('UPDATE', 1, 'DSP') = 1, 'Nilai sama tidak menulis audit');

-- Set 0 menghapus.
select pg_temp.cek((pg_temp.set25(1, 'DSP', 0) ->> 'penambahan') = '0', 'Set 0: penambahan 0');
select pg_temp.cek((select jumlah = 0 from pg_temp.baris25(1, 'DSP')), 'Set 0: baris penambahan terhapus');
select pg_temp.cek(pg_temp.audit25('DELETE', 1, 'DSP') = 1, 'Set 0 tercatat di audit_log');
select pg_temp.cek((pg_temp.set25(1, 'DSP', 0) ->> 'bon_awal') = '30', 'Set 0 tanpa baris: tidak galat, bon awal utuh');

-- Beberapa baris lama digabung; nilai lama tersimpan di audit.
select pg_temp.tambah23('2030-03-18', 2, 'DSP', 4);
select pg_temp.tambah23('2030-03-18', 2, 'DSP', 6);
select pg_temp.tambah23('2030-03-18', 2, 'DSP', 7);
select pg_temp.set25(2, 'DSP', 12);
select pg_temp.cek((select (jumlah, total) = (1::bigint, 12::bigint) from pg_temp.baris25(2, 'DSP')), 'Tiga baris lama digabung jadi satu baris qty 12');
select pg_temp.cek(pg_temp.audit25('UPDATE', 2, 'DSP') = 1 and pg_temp.audit25('DELETE', 2, 'DSP') = 2, 'Penggabungan tercatat: 1 UPDATE + 2 DELETE');

-- Di luar bon awal boleh; baris bon_awal tidak dibuat (keputusan No. 20). Motoris 6 tidak di-generate.
select pg_temp.cek((pg_temp.set25(6, 'LBD', 8) ->> 'sisa') = '8', 'Produk di luar bon awal: boleh, sisa 8');
select pg_temp.cek(not exists (select 1 from public.stok_mutasi where karyawan_id = pg_temp.mot(6) and produk_id = pg_temp.pid('LBD')
                               and tanggal = '2030-03-18' and jenis = 'bon_awal'),
  'Produk di luar bon awal: baris bon_awal tidak dibuat');

-- Sudah terjual: tidak boleh membuat sisa < 0.
select pg_temp.jual23('2030-03-18', 6, 'LBD', 5);
select pg_temp.harus_gagal($$select pg_temp.set25(6, 'LBD', 4)$$, 'Penambahan LA BOLD untuk Flat 6 minimal 5 (sudah terjual/N+ melebihi stok)', 'Penambahan baru membuat sisa < 0 ditolak, pesan menyebut minimal');
select pg_temp.harus_gagal($$select pg_temp.set25(6, 'LBD', 0)$$, 'Penambahan LA BOLD untuk Flat 6 minimal 5 (sudah terjual/N+ melebihi stok)', 'Set 0 saat sudah terjual ditolak, pesan menyebut minimal');
select pg_temp.cek((select (jumlah, total) = (1::bigint, 8::bigint) from pg_temp.baris25(6, 'LBD')), 'Penolakan tidak mengubah data');
select pg_temp.cek((pg_temp.set25(6, 'LBD', 5) ->> 'sisa') = '0', 'Turun sampai sama dengan terjual: boleh, sisa 0');

-- Minimal = terjual + N+ − bon awal − koreksi. D SUPER motoris 3: 35 + 3 − 30 − 2 = 6.
select pg_temp.set25(3, 'DSP', 10);
select pg_temp.jual23('2030-03-18', 3, 'DSP', 35);
insert into public.stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty) values
  (pg_temp.mot(3), pg_temp.pid('DSP'), '2030-03-18', 'nplus', -3),
  (pg_temp.mot(3), pg_temp.pid('DSP'), '2030-03-18', 'koreksi', 2);
select pg_temp.harus_gagal($$select pg_temp.set25(3, 'DSP', 5)$$, 'Penambahan D SUPER untuk Flat 3 minimal 6 (sudah terjual/N+ melebihi stok)', 'Minimal memperhitungkan terjual, N+, bon awal, koreksi');
select pg_temp.cek((pg_temp.set25(3, 'DSP', 6) ->> 'sisa') = '0', 'Tepat minimal: boleh, sisa 0');
-- Stok cukup tanpa penambahan: minimal 0, set 0 boleh walau sudah ada penjualan.
select pg_temp.jual23('2030-03-18', 4, 'DSP', 20);
select pg_temp.set25(4, 'DSP', 7);
select pg_temp.cek((pg_temp.set25(4, 'DSP', 0) ->> 'sisa') = '10', 'Terjual masih tercukupi bon awal: set 0 boleh');
select pg_temp.cek((select pg_get_functiondef(p.oid) like '%public.pastikan_sisa_stok(p_karyawan_id, p_produk_id, p_tanggal)%'
                    from pg_proc p where p.proname = 'set_penambahan' and p.pronamespace = 'public'::regnamespace),
  'pastikan_sisa_stok tetap dipanggil sebagai pengaman');

-- Tanggal & periode.
select pg_temp.harus_gagal($$select pg_temp.set25(1, 'DSP', 5, '2030-03-23')$$, '%Sabtu/Minggu%', 'Sabtu ditolak');
select pg_temp.harus_gagal($$select pg_temp.set25(1, 'DSP', 5, '2030-03-24')$$, '%Sabtu/Minggu%', 'Minggu ditolak');
select pg_temp.harus_gagal($$select pg_temp.set25(1, 'DSP', 5, '2030-04-01')$$, '%sudah ditutup%', 'Periode ditutup ditolak');
select pg_temp.harus_gagal($$select pg_temp.set25(1, 'DSP', 0, '2030-04-01')$$, '%sudah ditutup%', 'Periode ditutup: set 0 tanpa baris juga ditolak');

-- Produk & karyawan.
select pg_temp.harus_gagal($$select pg_temp.set25(1, 'DSP', -1)$$, '%bilangan bulat%', 'Qty negatif ditolak');
select pg_temp.harus_gagal($$select pg_temp.set25(1, 'DSP', 1000001)$$, '%bilangan bulat%', 'Qty terlalu besar ditolak');
select pg_temp.harus_gagal($$select public.set_penambahan(pg_temp.mot(1), pg_temp.pid('DSP'), '2030-03-18', null)$$, '%bilangan bulat%', 'Qty kosong ditolak');
update public.produk set is_active = false where kode = 'SC';
select pg_temp.harus_gagal($$select pg_temp.set25(1, 'SC', 5)$$, '%nonaktif%', 'Produk nonaktif ditolak');
update public.produk set is_active = true where kode = 'SC';
select pg_temp.harus_gagal($$select public.set_penambahan('00000000-0000-0000-0000-0000000000a1', pg_temp.pid('DSP'), '2030-03-18', 5)$$,
  '%bukan motoris aktif%', 'Admin bukan motoris ditolak');
update public.profiles set status = 'nonaktif' where id = pg_temp.mot(7);
select pg_temp.harus_gagal($$select pg_temp.set25(7, 'DSP', 5)$$, '%bukan motoris aktif%', 'Motoris nonaktif ditolak');
update public.profiles set status = 'aktif' where id = pg_temp.mot(7);

-- Motoris tidak bisa memanggil.
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000201';
select pg_temp.harus_gagal($$select pg_temp.set25(1, 'DSP', 5)$$, '%Akses ditolak%', 'Motoris tidak bisa memanggil set_penambahan');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
rollback;
set uji.hari_ini = '2026-11-06';

-- 26. Achievement hari berjalan (0027, keputusan No. 35 A)
-- Periode 2–27 Nov 2026 (HK target 20) diaktifkan sementara; semua di-rollback. Motoris A, Dede, C; hari ini dipatok per skenario.
-- Target EC GDP 12 → target × HK = 240. DSP = KPI GDP (EC), KOP = KPI Kopi (QTY).
-- Format: target/realisasi/resmi/persen/kekurangan/kebutuhan_per_hari/hari_berjalan/sisa_hk/badge.
create or replace function pg_temp.mot26(p_n int) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-000000000' || (300 + p_n))::uuid;
$$;
create or replace function pg_temp.ach26(p_n int, p_kpi text) returns text language sql stable as $$
  select format('%s/%s/%s/%s/%s/%s/%s/%s/%s', target, realisasi, realisasi_resmi, coalesce(persen::text, 'null'), kekurangan,
                coalesce(kebutuhan_per_hari::text, 'null'), hari_berjalan, sisa_hk, badge)
  from public.achievement_periode('11111111-0000-0000-0000-000000000005', pg_temp.mot26(p_n))
  where kpi::text = p_kpi;
$$;
create or replace function pg_temp.resmi26() returns text language sql stable as $$
  select md5(string_agg(format('%s/%s/%s/%s/%s/%s/%s/%s/%s', karyawan_id, hk_aktual, call, ec_p1, ec_p2, ec_gdp, omset, kopi, status_kpi), ',' order by karyawan_id))
  from public.realisasi_kpi where periode_id = '11111111-0000-0000-0000-000000000005';
$$;

begin;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set local uji.hari_ini = '2026-11-04';
insert into auth.users (id, email, raw_app_meta_data) values
 (pg_temp.mot26(1), 'a26@cws.test',   '{"role":"motoris","nama":"Motoris A","id_karyawan":"KRY301"}'),
 (pg_temp.mot26(2), 'dede@cws.test',  '{"role":"motoris","nama":"Dede","id_karyawan":"KRY302"}'),
 (pg_temp.mot26(3), 'c26@cws.test',   '{"role":"motoris","nama":"Motoris C","id_karyawan":"KRY303"}');
update periode_kpi set status = 'nonaktif' where status = 'aktif';
update periode_kpi set status = 'aktif', tgl_selesai = '2026-11-27', hk_target = 20 where id = '11111111-0000-0000-0000-000000000005';
insert into target_kpi (periode_id, karyawan_id, ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk)
select '11111111-0000-0000-0000-000000000005', pg_temp.mot26(n), 20, 10, 12, 60, 40, 10, 20 from generate_series(1, 3) n;
select public.generate_bon_awal(d::date,
  (select jsonb_agg(jsonb_build_object('produk_id', id, 'qty', 40)) from produk where kode in ('DSP', 'KOP')),
  array[pg_temp.mot26(1), pg_temp.mot26(2), pg_temp.mot26(3)])
from unnest(array['2026-11-02', '2026-11-03', '2026-11-04']) d;
-- A rekap 2, 3, 4 (GDP 5 × 3 = 15; Kopi 2 × 3 = 6); Dede rekap 2 & 4 (GDP 10; Kopi 4); C rekap 2 & 3 (GDP 8), belum rekap hari ini.
select public._simpan_rekap(pg_temp.mot26(1), d::date, pg_temp.data_rekap(30, 15, 8, 'DSP:5:10,KOP:1:2')) from unnest(array['2026-11-02', '2026-11-03', '2026-11-04']) d;
select public._simpan_rekap(pg_temp.mot26(2), d::date, pg_temp.data_rekap(30, 15, 8, 'DSP:5:10,KOP:1:2')) from unnest(array['2026-11-02', '2026-11-04']) d;
select public._simpan_rekap(pg_temp.mot26(3), d::date, pg_temp.data_rekap(30, 15, 8, 'DSP:4:10,KOP:1:2')) from unnest(array['2026-11-02', '2026-11-03']) d;

select pg_temp.cek(pg_temp.ach26(1, 'ec_gdp') = '12/5/5/41/7/14/3/17/jauh',
  'Motoris A: hari berjalan 3, total 15 → rata 5, sisa 17, butuh ceil((240−15)/17) = 14');
select pg_temp.cek(pg_temp.ach26(1, 'hk') = '20/3/3/15/17/null/3/17/jauh',
  'Motoris A: KPI HK kurang 17 = sisa 17 → masih terkejar (bukan waktu_habis)');
select pg_temp.cek(pg_temp.ach26(1, 'kopi') = '10/6/6/60/4/1/3/17/jauh',
  'Kopi: realisasi = total 6, sisa 4, butuh ceil(4/17) = 1');
select pg_temp.cek(pg_temp.ach26(2, 'ec_gdp') = '12/3/5/25/9/14/3/17/jauh',
  'Dede: rekap 2 dari 3 hari, total 10 → rata berjalan 3, resmi 5, sisa 17, butuh 14');
select pg_temp.cek(pg_temp.ach26(2, 'hk') = '20/2/2/10/18/null/3/17/waktu_habis',
  'Dede: KPI HK kurang 18 > sisa 17 → waktu_habis walau periode belum selesai');
select pg_temp.cek(pg_temp.ach26(3, 'ec_gdp') = '12/4/4/33/8/13/2/18/jauh'
               and pg_temp.ach26(3, 'hk') = '20/2/2/10/18/null/2/18/jauh',
  'Motoris C: belum rekap hari ini → hari berjalan 2, sisa 18, KPI HK 18 tidak > 18');

-- Realisasi resmi tidak berubah: tetap total ÷ HK aktual, dan hitung ulang menghasilkan nilai yang sama.
select pg_temp.cek((select (hk_aktual, ec_gdp, total_ec_gdp) = (2, 5, 10) from realisasi_kpi
                    where periode_id = '11111111-0000-0000-0000-000000000005' and karyawan_id = pg_temp.mot26(2)),
  'realisasi_kpi Dede: HK aktual 2, EC GDP resmi 5 (total 10 ÷ 2)');
create temp table _resmi26 on commit drop as select pg_temp.resmi26() as h;
select public.hitung_ulang_realisasi('11111111-0000-0000-0000-000000000005');
select pg_temp.cek((select h from _resmi26) = pg_temp.resmi26(), 'Hitung ulang: realisasi_kpi sama persis');

-- Periode tidak aktif: angka resmi (tabel Periode lalu).
savepoint s26;
update periode_kpi set status = 'nonaktif' where id = '11111111-0000-0000-0000-000000000005';
select pg_temp.cek(pg_temp.ach26(2, 'ec_gdp') = '12/5/5/41/7/13/2/18/jauh'
               and pg_temp.ach26(2, 'kopi') = '10/4/4/40/6/null/2/18/jauh'
               and pg_temp.ach26(2, 'hk') = '20/2/2/10/18/null/2/18/jauh',
  'Periode tidak aktif: realisasi resmi 5, sisa = target HK − HK aktual, Kopi tanpa kebutuhan, tanpa waktu_habis KPI HK');
rollback to s26;

-- Libur: 3 Nov tanpa bon & tanpa rekap → tidak dihitung.
savepoint s26;
delete from rekap_harian where tanggal = '2026-11-03';
delete from stok_mutasi where tanggal = '2026-11-03';
delete from bon_stok_harian where tanggal = '2026-11-03';
select pg_temp.cek(pg_temp.ach26(2, 'hk') = '20/2/2/10/18/null/2/18/jauh'
               and split_part(pg_temp.ach26(2, 'ec_gdp'), '/', 2) = '5',
  'Libur 3 Nov: Dede rekap 2 & 4 → hari berjalan 2 (bukan 3), sisa 18, rata 10/2 = 5');
rollback to s26;

-- Hari dengan rekap tanpa mutasi stok (data migrasi v1.3) tetap dihitung; baris bon_stok_harian saja juga dihitung.
savepoint s26;
delete from stok_mutasi where tanggal = '2026-11-03';
delete from bon_stok_harian where tanggal = '2026-11-03';
select pg_temp.cek(split_part(pg_temp.ach26(2, 'hk'), '/', 7) = '3', 'Hari dengan rekap tanpa mutasi (data migrasi) tetap dihitung');
delete from rekap_harian where tanggal = '2026-11-03';
select pg_temp.cek(split_part(pg_temp.ach26(2, 'hk'), '/', 7) = '2', 'Tanpa rekap & tanpa bon → tidak dihitung');
insert into bon_stok_harian (tanggal, produk_id, flat_total) values ('2026-11-03', pg_temp.pid('DSP'), 100);
select pg_temp.cek(split_part(pg_temp.ach26(2, 'hk'), '/', 7) = '3', 'Hari dengan baris bon_stok_harian saja tetap dihitung');
rollback to s26;

-- Rekap hari ini dihapus (soft delete) → tidak dihitung +1.
savepoint s26;
update rekap_harian set dihapus_pada = now() where karyawan_id = pg_temp.mot26(1) and tanggal = '2026-11-04';
select pg_temp.cek(split_part(pg_temp.ach26(1, 'hk'), '/', 7) = '2', 'Rekap hari ini terhapus → hari berjalan 2');
rollback to s26;

-- Hari pertama periode: 2 Nov.
set local uji.hari_ini = '2026-11-02';
select pg_temp.cek(split_part(pg_temp.ach26(1, 'hk'), '/', 7) = '1', 'Hari pertama, sudah rekap → hari berjalan 1');
-- Sebelum periode → 0, rata 0, sisa = HK target.
set local uji.hari_ini = '2026-10-30';
select pg_temp.cek(pg_temp.ach26(3, 'ec_gdp') = '12/0/4/0/12/12/0/20/jauh',
  'Sebelum periode: hari berjalan 0, rata 0, sisa = HK target 20, butuh ceil((240−8)/20) = 12');
-- Setelah periode → sisa 0, kebutuhan 0, belum tercapai = waktu_habis.
set local uji.hari_ini = '2026-11-30';
select pg_temp.cek(split_part(pg_temp.ach26(1, 'ec_gdp'), '/', 8) = '0'
               and split_part(pg_temp.ach26(1, 'ec_gdp'), '/', 6) = '0'
               and split_part(pg_temp.ach26(1, 'ec_gdp'), '/', 9) = 'waktu_habis'
               and split_part(pg_temp.ach26(1, 'hk'), '/', 7)::int <= 20,
  'Setelah periode: sisa 0, kebutuhan 0, waktu_habis, hari berjalan ≤ hari kerja periode');
-- Setelah periode dengan target HK motoris lebih besar dari hari berjalan → sisa tetap 0.
update target_kpi set hk = 22 where periode_id = '11111111-0000-0000-0000-000000000005' and karyawan_id = pg_temp.mot26(1);
select pg_temp.cek(split_part(pg_temp.ach26(1, 'hk'), '/', 8) = '0', 'Setelah periode: sisa 0 walau target HK motoris lebih besar');
rollback;

-- 27. Cetak Stok: Sisa hanya dari motoris yang sudah rekap (0027, keputusan No. 35 B)
-- Rabu 13 Mar 2030. D SUPER flat 210, 7 motoris bon 30, pembawaan 0. Motoris & helper dari bagian 23–24. Semua di-rollback.
create or replace function pg_temp.stok27(p_tanggal date default '2030-03-13', p_kode text default 'DSP') returns text language sql stable as $$
  select format('%s/%s/%s/%s/%s/%s', e ->> 'stok_awal', e ->> 'sisa', e ->> 'sisa_pembawaan', e ->> 'penjualan', e ->> 'penjualan_rekap', e ->> 'selisih_penjualan')
  from pg_temp.baris_stok(public.data_cetak_stok(p_tanggal), 'rokok', p_kode) e;
$$;
create or replace function pg_temp.status27(p_tanggal date default '2030-03-13') returns text language sql stable as $$
  select format('%s/%s/%s', r ->> 'sudah', r ->> 'total',
    coalesce((select string_agg(b ->> 'nama', ',') from jsonb_array_elements(r -> 'belum') b), ''))
  from (select public.data_cetak_stok(p_tanggal) -> 'rekap_motoris' as r) x;
$$;
create or replace function pg_temp.identitas27() returns boolean language sql stable as $$
  select (e ->> 'stok_awal')::int = (e ->> 'penjualan')::int + (e ->> 'sisa')::int + (e ->> 'sisa_pembawaan')::int
  from pg_temp.baris_stok(public.data_cetak_stok('2030-03-13'), 'rokok', 'DSP') e;
$$;

begin;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set local uji.hari_ini = '2030-03-13';
select public.generate_bon_awal('2030-03-13', jsonb_build_array(pg_temp.item23('DSP', 30, '210')), pg_temp.mot_semua());

select pg_temp.cek(pg_temp.stok27() = '210/0/0/210/0/210' and pg_temp.identitas27()
               and pg_temp.status27() = '0/7/Flat 1,Flat 2,Flat 3,Flat 4,Flat 5,Flat 6,Flat 7',
  'Belum ada rekap: Sisa 0, Penjualan 210; 0 dari 7 sudah rekap');

-- 5 motoris rekap: masing-masing sisa 4 → total 20.
select public._simpan_rekap(pg_temp.mot(n), '2030-03-13', pg_temp.data_rekap(10, 5, 2, 'DSP:5:26')) from generate_series(1, 5) n;
select pg_temp.cek(pg_temp.stok27() = '210/20/0/190/130/60' and pg_temp.identitas27()
               and pg_temp.status27() = '5/7/Flat 6,Flat 7',
  '5 motoris rekap, sisa 20: Penjualan 190; penjualan rekap 130, selisih 60; 5 dari 7, belum Flat 6 & 7');

-- 7 motoris rekap: sisa 7 + 8 → total 35.
select public._simpan_rekap(pg_temp.mot(6), '2030-03-13', pg_temp.data_rekap(10, 5, 2, 'DSP:5:23'));
select public._simpan_rekap(pg_temp.mot(7), '2030-03-13', pg_temp.data_rekap(10, 5, 2, 'DSP:5:22'));
select pg_temp.cek(pg_temp.stok27() = '210/35/0/175/175/0' and pg_temp.identitas27()
               and pg_temp.status27() = '7/7/',
  '7 motoris rekap, sisa 35: Penjualan 175; selisih 0; semua sudah rekap');

-- Rekap dihapus (soft delete) tidak dihitung sudah rekap: sisa Flat 7 keluar lagi dari Sisa.
select public.hapus_rekap((select id from rekap_harian where karyawan_id = pg_temp.mot(7) and tanggal = '2030-03-13' and dihapus_pada is null), 'Uji 27');
select pg_temp.cek(pg_temp.stok27() = '210/27/0/183/153/30' and pg_temp.identitas27()
               and pg_temp.status27() = '6/7/Flat 7',
  'Rekap terhapus: Sisa 27, Penjualan 183, 6 dari 7, belum Flat 7');

-- Sisa Pembawaan tetap mengurangi Penjualan; identitas tetap.
select pg_temp.bawa24('2030-03-13', 'DSP', 10);
select pg_temp.cek(pg_temp.stok27() = '210/27/10/173/153/20' and pg_temp.identitas27(),
  'Sisa Pembawaan 10: Penjualan 173; Stok Awal = Penjualan + Sisa + Sisa Pembawaan');

-- Stok Awal & keluar ke motoris tetap menghitung semua motoris (dasar tab Rincian tidak berubah).
select pg_temp.cek((select (e ->> 'bon_awal', e ->> 'keluar_ke_motoris', e ->> 'flat_total', e ->> 'jumlah_motoris') = ('210', '210', '210', '7')
                    from pg_temp.baris_stok(public.data_cetak_stok('2030-03-13'), 'rokok', 'DSP') e),
  'Bon awal, keluar ke motoris, flat total, jumlah motoris tidak bergantung pada rekap');

-- Y = motoris dengan bon > 0: baris bon awal qty 0 tidak dihitung; penambahan saja dihitung.
insert into stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty) values
  (pg_temp.mot(1), pg_temp.pid('DSP'), '2030-03-14', 'bon_awal', 0),
  (pg_temp.mot(2), pg_temp.pid('DSP'), '2030-03-14', 'penambahan', 5);
select pg_temp.cek(pg_temp.status27('2030-03-14') = '0/1/Flat 2', 'Motoris bon 0 tidak dihitung; hanya penambahan dihitung');
select pg_temp.cek(pg_temp.status27('2030-03-20') = '0/0/', 'Tanggal tanpa bon: 0 dari 0');
rollback;
set uji.hari_ini = '2026-11-06';

-- 28. Notifikasi Web Push (0028, keputusan No. 31 & 35)
-- Data seperti bagian 26 (periode 2–27 Nov 2026 aktif, HK target 20, hari ini 4 Nov): A rekap 2–4, Dede rekap 2 & 4,
-- C rekap 2 & 3 (belum hari ini), D punya target tanpa bon. Semua di-rollback.
-- Helper bagian 26 didefinisikan ulang (di runner satu-blok, pembuatannya ikut ter-rollback).
create or replace function pg_temp.mot26(p_n int) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-000000000' || (300 + p_n))::uuid;
$$;
create or replace function pg_temp.ach26(p_n int, p_kpi text) returns text language sql stable as $$
  select format('%s/%s/%s/%s/%s/%s/%s/%s/%s', target, realisasi, realisasi_resmi, coalesce(persen::text, 'null'), kekurangan,
                coalesce(kebutuhan_per_hari::text, 'null'), hari_berjalan, sisa_hk, badge)
  from public.achievement_periode('11111111-0000-0000-0000-000000000005', pg_temp.mot26(p_n))
  where kpi::text = p_kpi;
$$;
create or replace function pg_temp.pen28(p_jenis text, p_tanggal date default '2026-11-04') returns text language plpgsql as $$
declare v text;
begin
  execute format('select coalesce(string_agg(nama, '','' order by nama), '''') from public.%I($1) '
                 'where karyawan_id in (select pg_temp.mot26(n) from generate_series(1, 4) n)', '_penerima_' || p_jenis)
  into v using p_tanggal;
  return v;
end $$;
create or replace function pg_temp.kpi28(p_tanggal date default '2026-11-04') returns text language sql as $$
  select coalesce(string_agg(nama, ',' order by nama), '') from public._ringkasan_kpi_notifikasi(p_tanggal)
  where karyawan_id in (select pg_temp.mot26(n) from generate_series(1, 4) n);
$$;
-- Daftar KPI kurang menurut achievement_periode (dashboard), pembanding ringkasan notifikasi.
create or replace function pg_temp.kurang28(p_n int) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('kpi', kpi, 'realisasi', realisasi, 'target', target,
           'kebutuhan_per_hari', kebutuhan_per_hari, 'persen', persen, 'badge', badge) order by persen, urutan)
         filter (where (kpi <> 'hk' and badge in ('jauh', 'hampir', 'waktu_habis')) or (kpi = 'hk' and badge = 'waktu_habis')), '[]'::jsonb)
  from public.achievement_periode('11111111-0000-0000-0000-000000000005', pg_temp.mot26(p_n));
$$;

begin;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set local uji.hari_ini = '2026-11-04';
insert into auth.users (id, email, raw_app_meta_data) values
 (pg_temp.mot26(1), 'a26@cws.test',   '{"role":"motoris","nama":"Motoris A","id_karyawan":"KRY301"}'),
 (pg_temp.mot26(2), 'dede@cws.test',  '{"role":"motoris","nama":"Dede","id_karyawan":"KRY302"}'),
 (pg_temp.mot26(3), 'c26@cws.test',   '{"role":"motoris","nama":"Motoris C","id_karyawan":"KRY303"}'),
 (pg_temp.mot26(4), 'd28@cws.test',   '{"role":"motoris","nama":"Motoris D","id_karyawan":"KRY304"}');
update periode_kpi set status = 'nonaktif' where status = 'aktif';
update periode_kpi set status = 'aktif', tgl_selesai = '2026-11-27', hk_target = 20 where id = '11111111-0000-0000-0000-000000000005';
insert into target_kpi (periode_id, karyawan_id, ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk)
select '11111111-0000-0000-0000-000000000005', pg_temp.mot26(n), 20, 10, 12, 60, 40, 10, 20 from generate_series(1, 4) n;
select public.generate_bon_awal(d::date,
  (select jsonb_agg(jsonb_build_object('produk_id', id, 'qty', 40)) from produk where kode in ('DSP', 'KOP')),
  array[pg_temp.mot26(1), pg_temp.mot26(2), pg_temp.mot26(3)])
from unnest(array['2026-11-02', '2026-11-03', '2026-11-04']) d;
select public._simpan_rekap(pg_temp.mot26(1), d::date, pg_temp.data_rekap(30, 15, 8, 'DSP:5:10,KOP:1:2')) from unnest(array['2026-11-02', '2026-11-03', '2026-11-04']) d;
select public._simpan_rekap(pg_temp.mot26(2), d::date, pg_temp.data_rekap(30, 15, 8, 'DSP:5:10,KOP:1:2')) from unnest(array['2026-11-02', '2026-11-04']) d;
select public._simpan_rekap(pg_temp.mot26(3), d::date, pg_temp.data_rekap(30, 15, 8, 'DSP:4:10,KOP:1:2')) from unnest(array['2026-11-02', '2026-11-03']) d;

-- 28a. Refactor achievement: pembungkus = fungsi internal; contoh Dede (No. 35) tetap.
select pg_temp.cek(
  (select md5(string_agg(x::text, ',' order by x.karyawan_id, x.urutan)) from public.achievement_periode('11111111-0000-0000-0000-000000000005') x)
  = (select md5(string_agg(x::text, ',' order by x.karyawan_id, x.urutan)) from public._achievement_periode('11111111-0000-0000-0000-000000000005', null, '2026-11-04') x),
  'achievement_periode = _achievement_periode(hari ini)');
select pg_temp.cek(pg_temp.ach26(2, 'ec_gdp') = '12/3/5/25/9/14/3/17/jauh', 'Dede setelah refactor: rata berjalan 3, resmi 5, butuh 14');

-- 28b. Bon siap: hanya yang punya bon (bon awal + penambahan > 0) hari itu; klaim anti-dobel.
select pg_temp.cek(pg_temp.pen28('bon_siap') = 'Dede,Motoris A,Motoris C', 'Bon siap: A, Dede, C; D tanpa bon tidak menerima');
savepoint s28;
insert into stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty) values (pg_temp.mot26(4), pg_temp.pid('DSP'), '2026-11-04', 'bon_awal', 0);
select pg_temp.cek(pg_temp.pen28('bon_siap') = 'Dede,Motoris A,Motoris C', 'Bon awal qty 0 saja → tidak menerima');
insert into stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty) values (pg_temp.mot26(4), pg_temp.pid('DSP'), '2026-11-04', 'penambahan', 5);
select pg_temp.cek(pg_temp.pen28('bon_siap') = 'Dede,Motoris A,Motoris C,Motoris D', 'Penambahan saja (tanpa bon awal) → menerima');
rollback to s28;
select pg_temp.cek(public._catat_terkirim(pg_temp.mot26(1), 'bon_siap', '2026-11-04'), 'Klaim pertama berhasil');
select pg_temp.cek(not public._catat_terkirim(pg_temp.mot26(1), 'bon_siap', '2026-11-04'), 'Klaim kedua ditolak (tidak dobel)');
select pg_temp.cek(pg_temp.pen28('bon_siap') = 'Dede,Motoris C', 'Setelah tercatat: A tidak menerima bon siap lagi');
select pg_temp.cek(pg_temp.kpi28() = 'Dede,Motoris A,Motoris C', 'Klaim bon_siap tidak memengaruhi jenis lain');
select public._batal_terkirim(pg_temp.mot26(1), 'bon_siap', '2026-11-04');
select pg_temp.cek(pg_temp.pen28('bon_siap') = 'Dede,Motoris A,Motoris C', 'Klaim dilepas (semua perangkat gagal) → A menerima lagi');
update profiles set notifikasi_aktif = false where id = pg_temp.mot26(3);
select pg_temp.cek(pg_temp.pen28('bon_siap') = 'Dede,Motoris A' and pg_temp.pen28('pengingat_rekap') = '' and pg_temp.kpi28() = 'Dede,Motoris A',
  'notifikasi_aktif false → C tidak menerima jenis apa pun');
update profiles set notifikasi_aktif = true where id = pg_temp.mot26(3);
update profiles set status = 'nonaktif' where id = pg_temp.mot26(1);
select pg_temp.cek(pg_temp.pen28('bon_siap') = 'Dede,Motoris C', 'Motoris nonaktif tidak menerima');
update profiles set status = 'aktif' where id = pg_temp.mot26(1);
insert into stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty) values (pg_temp.mot26(1), pg_temp.pid('DSP'), '2026-11-07', 'bon_awal', 10);
select pg_temp.cek(pg_temp.pen28('bon_siap', '2026-11-07') = '' and pg_temp.pen28('pengingat_rekap', '2026-11-07') = ''
               and pg_temp.kpi28('2026-11-07') = '', 'Sabtu: tidak ada penerima walau ada bon');
rollback to s28;

-- 28c. Pengingat rekap: punya bon, belum rekap, setoran rokok belum dicetak (kunci_rekap.terkunci).
select pg_temp.cek(pg_temp.pen28('pengingat_rekap') = 'Motoris C', 'Pengingat: hanya C (A & Dede sudah rekap, D tanpa bon)');
update rekap_harian set dihapus_pada = now() where karyawan_id = pg_temp.mot26(1) and tanggal = '2026-11-04';
select pg_temp.cek(pg_temp.pen28('pengingat_rekap') = 'Motoris A,Motoris C', 'Rekap terhapus = belum rekap');
rollback to s28;
insert into kunci_rekap (tanggal) values ('2026-11-04');
select pg_temp.cek(pg_temp.pen28('pengingat_rekap') = '', 'Setoran rokok sudah dicetak (terkunci) → tidak ada pengingat');
update kunci_rekap set terkunci = false, dibuka_pada = now(), alasan_buka = 'Uji 28' where tanggal = '2026-11-04';
select pg_temp.cek(pg_temp.pen28('pengingat_rekap') = 'Motoris C', 'Kunci dibuka admin (baris tetap ada) → C menerima pengingat lagi');
select public._catat_terkirim(pg_temp.mot26(3), 'pengingat_rekap', '2026-11-04');
select pg_temp.cek(pg_temp.pen28('pengingat_rekap') = '', 'Sudah dikirimi pengingat → tidak dobel');
rollback to s28;

-- 28d. Ringkasan KPI: periode aktif, hari kerja, hanya yang punya bon hari itu; angka = achievement dashboard.
select pg_temp.cek(pg_temp.kpi28() = 'Dede,Motoris A,Motoris C', 'Info KPI: A, Dede, C; D (target tanpa bon) tidak menerima');
select pg_temp.cek((select (r.hari_ke, r.hk_target, r.bulan, r.tahun) = (3, 20, 11::smallint, 2026::smallint)
                    from public._ringkasan_kpi_notifikasi('2026-11-04') r where r.karyawan_id = pg_temp.mot26(2)),
  'Dede sudah rekap hari ini: hari ke-3 (= hari berjalan) dari 20, KPI November 2026');
select pg_temp.cek((select r.hari_ke from public._ringkasan_kpi_notifikasi('2026-11-04') r where r.karyawan_id = pg_temp.mot26(3)) = 3
               and split_part(pg_temp.ach26(3, 'hk'), '/', 7) = '2',
  'C belum rekap hari ini: hari berjalan 2 → hari ke-3');
select pg_temp.cek((select count(*) = 3 and bool_and(r.kurang = pg_temp.kurang28(n)) from generate_series(1, 3) n
                    join public._ringkasan_kpi_notifikasi('2026-11-04') r on r.karyawan_id = pg_temp.mot26(n)),
  'Daftar KPI kurang = achievement_periode (dashboard) untuk A, Dede, C');
select pg_temp.cek((select e @> '{"kpi":"ec_gdp","realisasi":3,"target":12,"kebutuhan_per_hari":14}'
                    from public._ringkasan_kpi_notifikasi('2026-11-04') r, jsonb_array_elements(r.kurang) e
                    where r.karyawan_id = pg_temp.mot26(2) and e ->> 'kpi' = 'ec_gdp'),
  'Contoh Dede (No. 35): EC GDP 3/12, butuh 14/hari');
select pg_temp.cek(exists (select 1 from public._ringkasan_kpi_notifikasi('2026-11-04') r, jsonb_array_elements(r.kurang) e
                           where r.karyawan_id = pg_temp.mot26(2) and e ->> 'kpi' = 'hk' and e ->> 'badge' = 'waktu_habis')
               and not exists (select 1 from public._ringkasan_kpi_notifikasi('2026-11-04') r, jsonb_array_elements(r.kurang) e
                               where r.karyawan_id = pg_temp.mot26(1) and e ->> 'kpi' = 'hk'),
  'KPI HK hanya muncul bila waktu_habis (Dede ya, A tidak)');
select pg_temp.cek((select bool_and(r.jumlah_aman = (select count(*) from public.achievement_periode('11111111-0000-0000-0000-000000000005', pg_temp.mot26(n))
                                                     where kpi <> 'hk' and badge in ('tercapai', 'over')))
                    from generate_series(1, 3) n join public._ringkasan_kpi_notifikasi('2026-11-04') r on r.karyawan_id = pg_temp.mot26(n)),
  'Jumlah KPI aman = KPI selain HK yang tercapai/over');
savepoint s28;
insert into stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty) values (pg_temp.mot26(4), pg_temp.pid('DSP'), '2026-11-04', 'penambahan', 5);
select pg_temp.cek(pg_temp.kpi28() = 'Dede,Motoris A,Motoris C,Motoris D', 'D mendapat penambahan → menerima info KPI');
rollback to s28;
select public._catat_terkirim(pg_temp.mot26(2), 'info_kpi', '2026-11-04');
select pg_temp.cek(pg_temp.kpi28() = 'Motoris A,Motoris C', 'Dede sudah dikirimi info KPI → tidak dobel');
rollback to s28;
insert into stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty) values (pg_temp.mot26(1), pg_temp.pid('DSP'), '2026-10-30', 'bon_awal', 10);
select pg_temp.cek(pg_temp.pen28('bon_siap', '2026-10-30') = 'Motoris A' and pg_temp.kpi28('2026-10-30') = '',
  'Di luar periode aktif (30 Okt): bon siap ya, info KPI kosong');
update periode_kpi set status = 'nonaktif' where id = '11111111-0000-0000-0000-000000000005';
select pg_temp.cek(pg_temp.kpi28() = '', 'Periode tidak aktif → info KPI kosong');
rollback to s28;

-- 28e. Hak akses: fungsi internal hanya service_role; langganan hanya milik sendiri.
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000302';
select pg_temp.harus_gagal($$select * from public._penerima_bon_siap('2026-11-04')$$, '%permission denied%', 'Motoris tidak bisa memanggil _penerima_bon_siap');
select pg_temp.harus_gagal($$select * from public._penerima_pengingat_rekap('2026-11-04')$$, '%permission denied%', 'Motoris tidak bisa memanggil _penerima_pengingat_rekap');
select pg_temp.harus_gagal($$select * from public._ringkasan_kpi_notifikasi('2026-11-04')$$, '%permission denied%', 'Motoris tidak bisa memanggil _ringkasan_kpi_notifikasi');
select pg_temp.harus_gagal($$select public._catat_terkirim(auth.uid(), 'bon_siap', '2026-11-04')$$, '%permission denied%', 'Motoris tidak bisa memanggil _catat_terkirim');
select pg_temp.harus_gagal($$select public._batal_terkirim(auth.uid(), 'bon_siap', '2026-11-04')$$, '%permission denied%', 'Motoris tidak bisa memanggil _batal_terkirim');
select pg_temp.harus_gagal($$select * from public._calon_penerima_notifikasi('2026-11-04', 'bon_siap')$$, '%permission denied%', 'Motoris tidak bisa memanggil _calon_penerima_notifikasi');
select pg_temp.harus_gagal($$select * from public._achievement_periode('11111111-0000-0000-0000-000000000005', null, null)$$, '%permission denied%', 'Motoris tidak bisa memanggil _achievement_periode');
select pg_temp.cek((select count(*) from public.achievement_periode('11111111-0000-0000-0000-000000000005')) = 7, 'Motoris: achievement_periode hanya miliknya (7 KPI)');

select public.simpan_langganan('https://push.contoh.test/dede', 'kunci-p256dh', 'kunci-auth', 'Uji');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000301';
select public.simpan_langganan('https://push.contoh.test/a', 'kunci-p256dh', 'kunci-auth');
select pg_temp.cek((select count(*) from push_langganan) = 1 and (select endpoint from push_langganan) = 'https://push.contoh.test/a',
  'Motoris A hanya melihat langganan miliknya');
delete from push_langganan where endpoint = 'https://push.contoh.test/dede';
select pg_temp.harus_gagal($$insert into push_langganan (karyawan_id, endpoint, p256dh, auth) values ('00000000-0000-0000-0000-000000000302', 'https://push.contoh.test/x', 'p', 'a')$$,
  '%row-level security%', 'Motoris tidak bisa menambah langganan atas nama motoris lain');
select pg_temp.harus_gagal($$select public.simpan_langganan('http://push.contoh.test/a', 'p', 'a')$$, '%tidak valid%', 'Endpoint bukan https ditolak');
update profiles set notifikasi_aktif = false where id = '00000000-0000-0000-0000-000000000302';
select pg_temp.cek((select count(*) from notifikasi_terkirim) = 0, 'Motoris tidak bisa melihat notifikasi_terkirim');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000302';
select pg_temp.cek((select count(*) from push_langganan) = 1, 'Langganan Dede tidak terhapus oleh motoris A');
select pg_temp.cek((select notifikasi_aktif from profiles where id = auth.uid()), 'Motoris lain tidak bisa mengubah notifikasi_aktif Dede');
update profiles set notifikasi_aktif = false where id = auth.uid();
select pg_temp.cek((select notifikasi_aktif from profiles where id = auth.uid()), 'Motoris tidak bisa update kolom profiles langsung');
select public.atur_notifikasi(false);
select pg_temp.cek(not (select notifikasi_aktif from profiles where id = auth.uid()), 'atur_notifikasi(false) mematikan notifikasi');
select public.simpan_langganan('https://push.contoh.test/dede', 'kunci-baru', 'auth-baru');
select pg_temp.cek((select notifikasi_aktif from profiles where id = auth.uid()) and (select count(*) from push_langganan) = 1,
  'simpan_langganan: upsert endpoint yang sama + notifikasi aktif');
-- HP dipakai bergantian: endpoint Dede disimpan oleh A → pindah ke A.
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000301';
select public.simpan_langganan('https://push.contoh.test/dede', 'kunci-a', 'auth-a');
select pg_temp.cek((select count(*) from push_langganan) = 2, 'Endpoint yang sama pindah ke motoris yang login');
select public.hapus_langganan('https://push.contoh.test/dede');
select pg_temp.cek((select count(*) from push_langganan) = 1 and not (select notifikasi_aktif from profiles where id = auth.uid()),
  'hapus_langganan: hapus perangkat ini + notifikasi mati');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000302';
select pg_temp.cek((select count(*) from push_langganan) = 0, 'Dede tidak lagi punya langganan di endpoint yang dipindah');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.harus_gagal($$select public.atur_notifikasi(true)$$, '%Akses ditolak%', 'Admin tidak bisa memakai atur_notifikasi');
select pg_temp.cek((select count(*) from push_langganan where karyawan_id in (pg_temp.mot26(1), pg_temp.mot26(2))) = 1, 'Admin melihat semua langganan');
reset role;
select public._catat_terkirim(pg_temp.mot26(2), 'bon_siap', '2026-11-04');
set local role authenticated;
select pg_temp.cek((select count(*) from notifikasi_terkirim where karyawan_id = pg_temp.mot26(2)) = 1, 'Admin melihat notifikasi_terkirim');
set local role service_role;
select pg_temp.cek(public._catat_terkirim(pg_temp.mot26(1), 'info_kpi', '2026-11-04')
               and (select count(*) from public._penerima_bon_siap('2026-11-04')) >= 0,
  'service_role bisa memanggil fungsi internal');
reset role;
rollback;

-- 29. Manajemen outlet (0029, PRD 4.14)
-- Admin = a1, motoris = b1. Semua di-rollback. harus_gagal didefinisikan ulang (runner satu-blok).
create or replace function pg_temp.harus_gagal(p_sql text, p_pola text, p_nama text) returns void language plpgsql as $$
declare v_pesan text; v_kode text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_pesan = message_text, v_kode = returned_sqlstate;
  end;
  if v_pesan is null then raise exception 'GAGAL: % (diterima)', p_nama; end if;
  if v_pesan not like p_pola then raise exception 'GAGAL: % — pesan: % (%)', p_nama, v_pesan, v_kode; end if;
  raise notice 'OK  %', p_nama;
end $$;
create or replace function pg_temp.o29() returns uuid language sql stable as $$ select current_setting('uji.o1')::uuid $$;
create or replace function pg_temp.audit29() returns bigint language sql stable as $$
  select count(*) from public.audit_log where tabel = 'outlet' and record_id = pg_temp.o29()::text $$;

begin;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set local role authenticated;

-- 29a. Tambah & edit
select set_config('uji.o1', public.simpan_outlet(null,
  '{"nama_outlet":" Toko Uji 29 ","kode_outlet":" K29-001 ","zona":"Z29","sektor":"S29","alamat_outlet":"Jl. A","lat":"-6.97","lng":"108.48"}')::text, true);
select pg_temp.cek((select nama_outlet = 'Toko Uji 29' and kode_outlet = 'K29-001' and status = 'aktif'
                      and dibuat_oleh = '00000000-0000-0000-0000-0000000000a1' and diubah_oleh = dibuat_oleh
                    from outlet where id = pg_temp.o29()), 'simpan_outlet: tambah, trim, dibuat_oleh admin');
select pg_temp.cek(pg_temp.audit29() = 1, 'Audit INSERT outlet tercatat');
select pg_temp.harus_gagal($$select public.simpan_outlet(null, '{"nama_outlet":"Toko Lain","kode_outlet":"k29-001"}')$$,
  '%k29-001 sudah dipakai oleh Toko Uji 29%', 'Kode outlet ganda (beda huruf) ditolak');
select pg_temp.harus_gagal($$insert into outlet (nama_outlet, kode_outlet) values ('Toko Lain', 'k29-001')$$,
  '%outlet_kode_unik%', 'Index unik kode menolak insert langsung');
select pg_temp.harus_gagal($$select public.simpan_outlet(null, '{"nama_outlet":"  "}')$$, '%Nama outlet wajib%', 'Nama kosong ditolak');
select pg_temp.harus_gagal($$select public.simpan_outlet(null, '{"nama_outlet":"Toko B","lat":"-6.9"}')$$,
  '%berpasangan%', 'simpan_outlet: lat tanpa lng ditolak');
select pg_temp.harus_gagal($$insert into outlet (nama_outlet, lat) values ('Toko B', -6.9)$$,
  '%outlet_koordinat_lengkap%', 'Tabel: lat tanpa lng ditolak');
select pg_temp.harus_gagal($$update outlet set lng = null where id = pg_temp.o29()$$,
  '%outlet_koordinat_lengkap%', 'Tabel: hapus lng saja ditolak');
select pg_temp.harus_gagal($$select public.simpan_outlet(null, '{"nama_outlet":"Toko B","lat":"51.5","lng":"-0.12"}')$$,
  '%luar wilayah Indonesia%', 'Koordinat di luar Indonesia ditolak');
select pg_temp.harus_gagal($$select public.simpan_outlet(null, '{"nama_outlet":"Toko B","lat":"abc","lng":"108"}')$$,
  '%harus berupa angka%', 'Koordinat bukan angka ditolak');
select public.simpan_outlet(pg_temp.o29(),
  '{"nama_outlet":"Toko Uji 29","kode_outlet":"K29-001","zona":"Z29","sektor":"S29","alamat_outlet":"Jl. B","lat":"-6.97","lng":"108.48"}');
select pg_temp.cek((select alamat_outlet from outlet where id = pg_temp.o29()) = 'Jl. B' and pg_temp.audit29() = 2,
  'simpan_outlet: edit + audit UPDATE');
select public.simpan_outlet(pg_temp.o29(),
  '{"nama_outlet":"Toko Uji 29","kode_outlet":"K29-001","zona":"Z29","sektor":"S29","alamat_outlet":"Jl. B","lat":"-6.97","lng":"108.48"}');
select pg_temp.cek(pg_temp.audit29() = 2, 'Simpan tanpa perubahan tidak menambah audit');
select pg_temp.cek(public.simpan_outlet(pg_temp.o29(),
  '{"nama_outlet":"Toko Uji 29","kode_outlet":"k29-001","zona":"Z29","sektor":"S29","alamat_outlet":"Jl. B","lat":"-6.97","lng":"108.48"}') = pg_temp.o29(),
  'Kode sendiri (beda huruf) boleh disimpan ulang');
select pg_temp.harus_gagal($$select public.simpan_outlet(gen_random_uuid(), '{"nama_outlet":"X"}')$$,
  '%tidak ditemukan%', 'Edit outlet yang tidak ada ditolak');

-- 29b. Nonaktif / aktifkan
select pg_temp.harus_gagal($$select public.nonaktifkan_outlet(pg_temp.o29(), ' ')$$, '%Alasan%wajib%', 'Nonaktif tanpa alasan ditolak');
select public.nonaktifkan_outlet(pg_temp.o29(), 'Tutup permanen');
select pg_temp.cek((select status = 'nonaktif' and alasan_nonaktif = 'Tutup permanen' and dinonaktifkan_pada is not null
                    from outlet where id = pg_temp.o29()), 'nonaktifkan_outlet: status, alasan, waktu');
select pg_temp.cek((select alasan from audit_log where tabel = 'outlet' and record_id = pg_temp.o29()::text order by id desc limit 1)
                   = 'Tutup permanen', 'Audit nonaktif membawa alasan');
select pg_temp.harus_gagal($$select public.nonaktifkan_outlet(pg_temp.o29(), 'lagi')$$, '%sudah nonaktif%', 'Nonaktif dua kali ditolak');
select public.aktifkan_outlet(pg_temp.o29());
select pg_temp.cek((select status = 'aktif' and alasan_nonaktif is null and dinonaktifkan_pada is null
                    from outlet where id = pg_temp.o29()), 'aktifkan_outlet: kolom nonaktif dikosongkan');
select pg_temp.harus_gagal($$select public.aktifkan_outlet(pg_temp.o29())$$, '%sudah aktif%', 'Aktifkan outlet aktif ditolak');
select pg_temp.harus_gagal($$update outlet set status = 'nonaktif' where id = pg_temp.o29()$$,
  '%outlet_nonaktif_lengkap%', 'Nonaktif tanpa dinonaktifkan_pada ditolak tabel');

-- 29c. Foto: path wajib outlet/<outlet_id>/<uuid>.jpg
select pg_temp.harus_gagal(format($$select public.simpan_foto_outlet(%L, %L)$$, pg_temp.o29(),
  'outlet/' || gen_random_uuid() || '/' || gen_random_uuid() || '.jpg'), '%berpola%', 'Foto: folder outlet lain ditolak');
select pg_temp.harus_gagal(format($$select public.simpan_foto_outlet(%L, %L)$$, pg_temp.o29(),
  'outlet/' || pg_temp.o29() || '/' || gen_random_uuid() || '.png'), '%berpola%', 'Foto: bukan .jpg ditolak');
select pg_temp.harus_gagal(format($$select public.simpan_foto_outlet(%L, %L)$$, pg_temp.o29(),
  'outlet/' || pg_temp.o29() || '/foto.jpg'), '%berpola%', 'Foto: nama bukan uuid ditolak');
select pg_temp.harus_gagal(format($$select public.simpan_foto_outlet(%L, %L)$$, pg_temp.o29(),
  'x/outlet/' || pg_temp.o29() || '/' || gen_random_uuid() || '.jpg'), '%berpola%', 'Foto: awalan lain ditolak');
select pg_temp.harus_gagal(format($$update outlet set foto_path = 'outlet/x.jpg' where id = %L$$, pg_temp.o29()),
  '%outlet_foto_path_pola%', 'Tabel: foto_path salah pola ditolak');
select set_config('uji.f1', 'outlet/' || pg_temp.o29() || '/11111111-2222-3333-4444-555555555555.jpg', true);
select pg_temp.cek(public.simpan_foto_outlet(pg_temp.o29(), current_setting('uji.f1')) is null, 'Foto pertama: tidak ada foto lama');
select pg_temp.cek(public.simpan_foto_outlet(pg_temp.o29(), 'outlet/' || pg_temp.o29() || '/aaaaaaaa-2222-3333-4444-555555555555.jpg')
                   = current_setting('uji.f1'), 'Ganti foto: path lama dikembalikan');

-- 29d. Hapus permanen ditolak
select pg_temp.harus_gagal($$delete from outlet where id = pg_temp.o29()$$, '%nonaktifkan saja%', 'Admin tidak bisa hapus permanen outlet');

-- 29e. Baca peta & daftar: 1.500 titik kembali utuh (bukan terpotong 1000)
reset role;
insert into outlet (zona, sektor, kode_outlet, nama_outlet, lat, lng)
select 'ZD29', 'SD' || (n % 3), 'D29-' || lpad(n::text, 4, '0'), 'Dummy ' || lpad(n::text, 4, '0'), -7 + n * 0.0001, 108.5
from generate_series(1, 1500) n;
insert into outlet (zona, nama_outlet) values ('ZD29', 'Dummy tanpa titik');
set local role authenticated;
select pg_temp.cek(jsonb_array_length(public.daftar_titik_outlet('ZD29')) = 1500, 'daftar_titik_outlet: 1.500 titik semua kembali');
select pg_temp.cek((select jsonb_array_length(e) = 6 and e ->> 3 like 'Dummy%' and e ->> 5 = 'false'
                    from jsonb_array_elements(public.daftar_titik_outlet('ZD29')) e limit 1), 'Titik ringkas [id,lat,lng,nama,kode,ada_foto]');
select pg_temp.cek(jsonb_array_length(public.daftar_titik_outlet('ZD29', 'SD1')) = 500
               and jsonb_array_length(public.daftar_titik_outlet(null, null, null, 'd29-001')) = 10
               and jsonb_array_length(public.daftar_titik_outlet(null, null, 'nonaktif', 'D29-')) = 0
               and jsonb_array_length(public.daftar_titik_outlet(null, null, null, '%')) = 0,
  'daftar_titik_outlet: filter sektor, cari kode, status, % literal');
select pg_temp.cek((select (d ->> 'total')::int = 1501 and jsonb_array_length(d -> 'baris') = 50
                       and d -> 'baris' -> 0 ->> 'nama_outlet' = 'Dummy 0051'
                    from public.daftar_outlet('ZD29', null, null, null, 2, 50) d), 'daftar_outlet: total & halaman 2');
select pg_temp.cek(jsonb_array_length(public.daftar_outlet('ZD29', null, null, null, 1, 5000) -> 'baris') = 200,
  'daftar_outlet: per halaman maksimal 200');
select pg_temp.cek((select i -> 'zona' ? 'ZD29' and i -> 'zona' ? 'Z29' and (i ->> 'tanpa_koordinat')::int >= 1
                    from public.info_outlet() i), 'info_outlet: zona unik & ringkasan');

-- 29f. Hanya admin
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.cek((select count(*) from outlet) = 0, 'Motoris tidak melihat outlet');
select pg_temp.harus_gagal($$insert into outlet (nama_outlet) values ('Liar')$$, '%row-level security%', 'Motoris tidak bisa insert outlet');
select pg_temp.harus_gagal($$select public.simpan_outlet(null, '{"nama_outlet":"Liar"}')$$, '%Akses ditolak%', 'Motoris: simpan_outlet ditolak');
select pg_temp.harus_gagal(format($$select public.nonaktifkan_outlet(%L, 'x')$$, pg_temp.o29()), '%Akses ditolak%', 'Motoris: nonaktifkan ditolak');
select pg_temp.harus_gagal(format($$select public.aktifkan_outlet(%L)$$, pg_temp.o29()), '%Akses ditolak%', 'Motoris: aktifkan ditolak');
select pg_temp.harus_gagal(format($$select public.simpan_foto_outlet(%L, 'outlet/x.jpg')$$, pg_temp.o29()), '%Akses ditolak%', 'Motoris: simpan foto ditolak');
select pg_temp.harus_gagal($$select public.daftar_titik_outlet()$$, '%Akses ditolak%', 'Motoris: daftar_titik_outlet ditolak');
select pg_temp.harus_gagal($$select public.daftar_outlet()$$, '%Akses ditolak%', 'Motoris: daftar_outlet ditolak');
select pg_temp.harus_gagal($$select public.info_outlet()$$, '%Akses ditolak%', 'Motoris: info_outlet ditolak');
reset role;
set local role anon;
select pg_temp.harus_gagal($$select public.daftar_titik_outlet()$$, '%permission denied%', 'Anon tidak bisa memanggil fungsi outlet');
reset role;

-- 29g. Impor (koneksi DB langsung, app.migrasi='impor'): tanpa audit, diubah_pada sheet dipertahankan
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select set_config('app.migrasi', 'impor', true);
select set_config('uji.audit_sblm', (select count(*) from audit_log where tabel = 'outlet')::text, true);
insert into outlet (id, nama_outlet, kode_outlet, status, dinonaktifkan_pada, alasan_nonaktif, diubah_pada, dibuat_oleh)
values ('29292929-0000-0000-0000-000000000001', 'Impor Lama', 'IMP-1', 'nonaktif', now(),
        'Nonaktif di data lama (Maping Outlet)', '2025-03-04 10:00+07', null);
select pg_temp.cek((select diubah_pada = '2025-03-04 10:00+07' and diubah_oleh is null and dibuat_oleh is null
                    from outlet where id = '29292929-0000-0000-0000-000000000001'), 'Impor: diubah_pada sheet dipertahankan, pengubah null');
select pg_temp.cek((select count(*) from audit_log where tabel = 'outlet') = current_setting('uji.audit_sblm')::bigint,
  'Impor tidak menulis audit_log');
select pg_temp.harus_gagal($$delete from outlet where id = '29292929-0000-0000-0000-000000000001'$$, '%nonaktifkan saja%',
  'Pintas impor tidak membolehkan hapus');
select set_config('app.migrasi', 'hapus', true);
delete from outlet where id = '29292929-0000-0000-0000-000000000001';
select pg_temp.cek(not exists (select 1 from outlet where id = '29292929-0000-0000-0000-000000000001'), 'app.migrasi=hapus: skrip boleh hapus');
select set_config('app.migrasi', '', true);
select pg_temp.harus_gagal($$delete from outlet where kode_outlet = 'D29-0001'$$, '%nonaktifkan saja%', 'Superuser tanpa pintas tetap tidak bisa hapus');
rollback;

-- 30. Cek outlet (0030, PRD 4.15, keputusan No. 37)
-- Admin = a1, motoris = b1. Semua di-rollback. Helper didefinisikan ulang (runner satu-blok).
create or replace function pg_temp.cek(kondisi boolean, nama text) returns void language plpgsql as $$
begin
  if not coalesce(kondisi, false) then raise exception 'GAGAL: %', nama; end if;
  raise notice 'OK  %', nama;
end $$;
create or replace function pg_temp.harus_gagal(p_sql text, p_pola text, p_nama text) returns void language plpgsql as $$
declare v_pesan text; v_kode text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_pesan = message_text, v_kode = returned_sqlstate;
  end;
  if v_pesan is null then raise exception 'GAGAL: % (diterima)', p_nama; end if;
  if v_pesan not like p_pola then raise exception 'GAGAL: % — pesan: % (%)', p_nama, v_pesan, v_kode; end if;
  raise notice 'OK  %', p_nama;
end $$;
-- uji.oN = id outlet ke-N, uji.cX = id daftar cek X, i30(X, N) = item outlet N di daftar X, f30(N, h) = path foto.
create or replace function pg_temp.o30(n int) returns uuid language sql stable as $$ select current_setting('uji.o' || n)::uuid $$;
create or replace function pg_temp.c30(k text) returns uuid language sql stable as $$ select current_setting('uji.c' || k)::uuid $$;
create or replace function pg_temp.i30(k text, n int) returns uuid language sql stable as $$
  select id from public.cek_outlet_item where cek_outlet_id = pg_temp.c30(k) and outlet_id = pg_temp.o30(n) $$;
create or replace function pg_temp.f30(n int, h text) returns text language sql stable as $$
  select 'outlet/' || pg_temp.o30(n) || '/' || h || '0000000-0000-4000-8000-000000000000.jpg' $$;

begin;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set local role authenticated;

-- Data: o1–o3 aktif bertitik, o4 tanpa titik, o5 nonaktif
select set_config('uji.o1', public.simpan_outlet(null, '{"nama_outlet":"Cek Satu","kode_outlet":"C30-1","lat":"-6.970","lng":"108.480"}')::text, true);
select set_config('uji.o2', public.simpan_outlet(null, '{"nama_outlet":"Cek Dua","kode_outlet":"C30-2","lat":"-6.975","lng":"108.485"}')::text, true);
select set_config('uji.o3', public.simpan_outlet(null, '{"nama_outlet":"Cek Tiga","kode_outlet":"C30-3","lat":"-6.980","lng":"108.490"}')::text, true);
select set_config('uji.o4', public.simpan_outlet(null, '{"nama_outlet":"Cek Tanpa Titik","kode_outlet":"C30-4"}')::text, true);
select set_config('uji.o5', public.simpan_outlet(null, '{"nama_outlet":"Cek Nonaktif","kode_outlet":"C30-5","lat":"-6.98","lng":"108.49"}')::text, true);
select public.nonaktifkan_outlet(pg_temp.o30(5), 'Tutup');

-- 30a. Buat daftar
select pg_temp.harus_gagal(format($$select public.buat_cek_outlet('A', '2026-11-09', array[%L, %L]::uuid[])$$, pg_temp.o30(1), pg_temp.o30(4)),
  '%tanpa titik GPS: Cek Tanpa Titik%', 'Buat: outlet tanpa koordinat ditolak dengan nama');
select pg_temp.harus_gagal(format($$select public.buat_cek_outlet('A', '2026-11-09', array[%L, %L]::uuid[])$$, pg_temp.o30(1), pg_temp.o30(5)),
  '%nonaktif: Cek Nonaktif%', 'Buat: outlet nonaktif ditolak dengan nama');
select pg_temp.harus_gagal(format($$select public.buat_cek_outlet('A', '2026-11-09', array[%L]::uuid[])$$, gen_random_uuid()),
  '%1 outlet tidak ditemukan%', 'Buat: outlet tidak ada ditolak');
select pg_temp.harus_gagal($$select public.buat_cek_outlet('A', '2026-11-09', '{}')$$, '%minimal 1 outlet%', 'Buat: tanpa outlet ditolak');
select pg_temp.harus_gagal(format($$select public.buat_cek_outlet('  ', '2026-11-09', array[%L]::uuid[])$$, pg_temp.o30(1)),
  '%Nama daftar cek wajib%', 'Buat: nama kosong ditolak');
select set_config('uji.cA', public.buat_cek_outlet(' Daftar A ', '2026-11-09',
  array[pg_temp.o30(2), pg_temp.o30(1), pg_temp.o30(2), null])::text, true);
select pg_temp.cek((select nama = 'Daftar A' and status = 'rencana' and dibuat_oleh = '00000000-0000-0000-0000-0000000000a1'
                    from cek_outlet where id = pg_temp.c30('A')), 'Buat: nama di-trim, status rencana, dibuat_oleh admin');
select pg_temp.cek((select array_agg(outlet_id order by urutan) = array[pg_temp.o30(2), pg_temp.o30(1)]
                      and array_agg(urutan order by urutan) = array[1, 2]
                    from cek_outlet_item where cek_outlet_id = pg_temp.c30('A')), 'Buat: duplikat & null dibuang, urutan sesuai array');
select pg_temp.cek((select count(*) from audit_log where tabel = 'cek_outlet' and record_id = pg_temp.c30('A')::text) = 1
               and (select count(*) from audit_log where tabel = 'cek_outlet_item' and aksi = 'INSERT'
                    and data_baru ->> 'cek_outlet_id' = pg_temp.c30('A')::text) = 2, 'Audit buat daftar & item');

-- Batas 100 (outlet dummy dibuat langsung)
reset role;
insert into outlet (nama_outlet, kode_outlet, lat, lng)
select 'Dummy30 ' || lpad(n::text, 3, '0'), 'D30-' || n, -7 + n * 0.0001, 108.5 from generate_series(1, 101) n;
set local role authenticated;
select pg_temp.harus_gagal($$select public.buat_cek_outlet('Besar', '2026-11-09',
  (select array_agg(id) from outlet where kode_outlet like 'D30-%'))$$, '%Maksimal 100 outlet%dipilih 101%', 'Buat: 101 outlet ditolak');
select set_config('uji.cB', public.buat_cek_outlet('Daftar B', '2026-11-10',
  (select array_agg(id order by nama_outlet) from outlet where kode_outlet like 'D30-%' and nama_outlet <= 'Dummy30 099'))::text, true);
select pg_temp.cek((select count(*) from cek_outlet_item where cek_outlet_id = pg_temp.c30('B')) = 99, 'Buat: 99 outlet diterima');

-- 30b. Tambah & hapus outlet
select pg_temp.cek(public.tambah_outlet_cek(pg_temp.c30('B'), array[pg_temp.o30(1)]) = 1, 'Tambah: 1 outlet (total 100)');
select pg_temp.harus_gagal(format($$select public.tambah_outlet_cek(%L, array[%L]::uuid[])$$, pg_temp.c30('B'), pg_temp.o30(2)),
  '%Maksimal 100 outlet%sudah 100, ditambah 1%', 'Tambah: melewati 100 ditolak');
select pg_temp.cek(public.tambah_outlet_cek(pg_temp.c30('B'), array[pg_temp.o30(1)]) = 0, 'Tambah: outlet yang sudah ada dilewati');
select pg_temp.harus_gagal(format($$select public.tambah_outlet_cek(%L, array[%L]::uuid[])$$, pg_temp.c30('A'), pg_temp.o30(4)),
  '%tanpa titik GPS%', 'Tambah: outlet tanpa koordinat ditolak');
select pg_temp.cek(public.tambah_outlet_cek(pg_temp.c30('A'), array[pg_temp.o30(3), pg_temp.o30(2)]) = 1, 'Tambah: hanya outlet baru dihitung');
select pg_temp.cek((select urutan from cek_outlet_item where id = pg_temp.i30('A', 3)) = 3, 'Tambah: urutan di akhir');

-- 30c. Urutan
select pg_temp.harus_gagal(format($$select public.simpan_urutan_cek(%L, array[%L, %L]::uuid[])$$, pg_temp.c30('A'),
  pg_temp.i30('A', 1), pg_temp.i30('A', 2)), '%Urutan tidak valid%', 'Urutan: kurang item ditolak');
select pg_temp.harus_gagal(format($$select public.simpan_urutan_cek(%L, array[%L, %L, %L]::uuid[])$$, pg_temp.c30('A'),
  pg_temp.i30('A', 1), pg_temp.i30('A', 1), pg_temp.i30('A', 2)), '%Urutan tidak valid%', 'Urutan: duplikat ditolak');
select pg_temp.harus_gagal(format($$select public.simpan_urutan_cek(%L, array[%L, %L, %L]::uuid[])$$, pg_temp.c30('A'),
  pg_temp.i30('A', 1), pg_temp.i30('A', 2), pg_temp.i30('B', 1)), '%Urutan tidak valid%', 'Urutan: item daftar lain ditolak');
select pg_temp.harus_gagal(format($$select public.simpan_urutan_cek(%L, array[%L, %L, %L, %L]::uuid[])$$, pg_temp.c30('A'),
  pg_temp.i30('A', 1), pg_temp.i30('A', 2), pg_temp.i30('A', 3), gen_random_uuid()), '%Urutan tidak valid%', 'Urutan: kelebihan item ditolak');
select set_config('uji.audit_urut', (select count(*) from audit_log where tabel = 'cek_outlet_item')::text, true);
select public.simpan_urutan_cek(pg_temp.c30('A'), array[pg_temp.i30('A', 1), pg_temp.i30('A', 3), pg_temp.i30('A', 2)]);
select pg_temp.cek((select array_agg(outlet_id order by urutan) = array[pg_temp.o30(1), pg_temp.o30(3), pg_temp.o30(2)]
                    from cek_outlet_item where cek_outlet_id = pg_temp.c30('A')), 'Urutan: valid tersimpan');
select pg_temp.cek((select count(*) from audit_log where tabel = 'cek_outlet_item') = current_setting('uji.audit_urut')::bigint,
  'Urutan: susun ulang tidak menambah audit');

-- 30d. Catat hasil
select pg_temp.harus_gagal(format($$select public.catat_hasil_cek(%L, 'belum', null, null, null, null, null, null)$$, pg_temp.i30('A', 1)),
  '%Pilih status%', 'Catat: status belum ditolak untuk cek pertama');
select pg_temp.harus_gagal(format($$select public.catat_hasil_cek(%L, 'sudah_dicek', null, %L, null, null, null, null)$$,
  pg_temp.i30('A', 1), pg_temp.f30(2, 'a')), '%berpola%', 'Catat: foto folder outlet lain ditolak');
select pg_temp.harus_gagal(format($$select public.catat_hasil_cek(%L, 'sudah_dicek', null, null, -6.9, null, null, null)$$, pg_temp.i30('A', 1)),
  '%berpasangan%', 'Catat: lat tanpa lng ditolak');
select pg_temp.harus_gagal(format($$select public.catat_hasil_cek(%L, 'sudah_dicek', repeat('x', 501), null, null, null, null, null)$$, pg_temp.i30('A', 1)),
  '%maksimal 500%', 'Catat: catatan > 500 ditolak');
-- Foto utama outlet o1 sebelumnya (dari halaman outlet)
select public.simpan_foto_outlet(pg_temp.o30(1), pg_temp.f30(1, '0'));
select pg_temp.cek((select (h -> 'foto_lama') = to_jsonb(array[pg_temp.f30(1, '0')]) and (h ->> 'foto_utama')::boolean
                    from public.catat_hasil_cek(pg_temp.i30('A', 1), 'sudah_dicek', ' Rak penuh ', pg_temp.f30(1, 'a'),
                                                -6.9701, 108.4801, 12, 'abaikan') h),
  'Catat: foto lama outlet dikembalikan, foto_utama true');
select pg_temp.cek((select status = 'sudah_dicek' and catatan_temuan = 'Rak penuh' and foto_path = pg_temp.f30(1, 'a')
                      and dicek_oleh = '00000000-0000-0000-0000-0000000000a1' and dicek_pada is not null
                      and akurasi_gps_m = 12 and keterangan_gps is null
                    from cek_outlet_item where id = pg_temp.i30('A', 1)), 'Catat: hasil, dicek_oleh, dicek_pada, GPS tersimpan');
select pg_temp.cek((select status from cek_outlet where id = pg_temp.c30('A')) = 'berjalan', 'Catat: status daftar rencana → berjalan');
select pg_temp.cek((select foto_path from outlet where id = pg_temp.o30(1)) = pg_temp.f30(1, 'a'), 'Catat: foto cek jadi foto utama outlet');
select pg_temp.cek(not public.foto_masih_dipakai(pg_temp.f30(1, '0')), 'foto_masih_dipakai: foto lama tak dirujuk → false');
select pg_temp.cek(public.foto_masih_dipakai(pg_temp.f30(1, 'a')), 'foto_masih_dipakai: foto utama → true');
-- Tanpa GPS: keterangan disimpan
select public.catat_hasil_cek(pg_temp.i30('A', 3), 'tutup', null, null, null, null, 5, ' Izin lokasi ditolak ');
select pg_temp.cek((select lat is null and akurasi_gps_m is null and keterangan_gps = 'Izin lokasi ditolak'
                    from cek_outlet_item where id = pg_temp.i30('A', 3)), 'Catat: tanpa GPS + keterangan');
select pg_temp.cek((select (d -> 'item' -> 0 ->> 'jarak_m')::int between 10 and 20 and d -> 'item' -> 1 ->> 'jarak_m' is null
                       and d -> 'item' -> 0 -> 'outlet' ->> 'nama_outlet' = 'Cek Satu'
                    from public.detail_cek_outlet(pg_temp.c30('A')) d), 'detail_cek_outlet: urutan, jarak_m, data outlet');
select pg_temp.cek((select (e ->> 'total')::int = 3 and (e ->> 'dikunjungi')::int = 2 and (e ->> 'sudah_dicek')::int = 1
                       and (e ->> 'tutup')::int = 1 and (e ->> 'tidak_ditemukan')::int = 0
                    from jsonb_array_elements(public.daftar_cek_outlet()) e where e ->> 'id' = pg_temp.c30('A')::text),
  'daftar_cek_outlet: progres & rincian status');
select pg_temp.cek(jsonb_array_length(public.daftar_cek_outlet('selesai')) = 0, 'daftar_cek_outlet: filter status');

-- Foto lama yang masih dirujuk riwayat tidak boleh dihapus: o1 difoto ulang di daftar B
select pg_temp.cek((select (h -> 'foto_lama') = to_jsonb(array[pg_temp.f30(1, 'a')])
                    from public.catat_hasil_cek(pg_temp.i30('B', 1), 'sudah_dicek', null, pg_temp.f30(1, 'b'), null, null, null, null) h),
  'Cek B: foto utama lama (foto riwayat A) dikembalikan sebagai kandidat');
select pg_temp.cek(public.foto_masih_dipakai(pg_temp.f30(1, 'a')), 'Foto riwayat A masih dirujuk → foto_masih_dipakai true');
-- Ganti foto lewat halaman outlet: foto B tetap dirujuk riwayat B
select pg_temp.cek(public.simpan_foto_outlet(pg_temp.o30(1), pg_temp.f30(1, 'c')) = pg_temp.f30(1, 'b')
               and public.foto_masih_dipakai(pg_temp.f30(1, 'b')), 'Ganti foto outlet: foto riwayat B tetap dipakai');
select public.simpan_foto_outlet(pg_temp.o30(1), pg_temp.f30(1, 'b'));
select pg_temp.cek(not public.foto_masih_dipakai(pg_temp.f30(1, 'c')), 'Foto halaman outlet yang diganti → tidak dipakai');

-- 30e. Koreksi
select pg_temp.harus_gagal(format($$select public.catat_hasil_cek(%L, 'tidak_ditemukan', null, null, null, null, null, null)$$, pg_temp.i30('A', 1)),
  '%Alasan koreksi wajib%', 'Koreksi tanpa alasan ditolak');
select pg_temp.harus_gagal(format($$select public.catat_hasil_cek(%L, 'tidak_ditemukan', null, null, null, null, null, null, '  ')$$, pg_temp.i30('A', 1)),
  '%Alasan koreksi wajib%', 'Koreksi alasan kosong ditolak');
-- Koreksi A dengan foto baru: foto utama outlet (foto B, lebih baru) TIDAK ditimpa
select pg_temp.cek((select (h -> 'foto_lama') = to_jsonb(array[pg_temp.f30(1, 'a')]) and not (h ->> 'foto_utama')::boolean
                    from public.catat_hasil_cek(pg_temp.i30('A', 1), 'sudah_dicek', 'Rak penuh', pg_temp.f30(1, 'd'),
                                                -6.9701, 108.4801, 8, null, 'Foto salah') h),
  'Koreksi A + foto baru: hanya foto item lama dikembalikan, foto_utama false');
select pg_temp.cek((select foto_path from outlet where id = pg_temp.o30(1)) = pg_temp.f30(1, 'b'),
  'Koreksi daftar lama tidak menimpa foto utama dari daftar B');
select pg_temp.cek((select foto_path from cek_outlet_item where id = pg_temp.i30('A', 1)) = pg_temp.f30(1, 'd'), 'Koreksi: foto item diganti');
select pg_temp.cek((select alasan = 'Foto salah' and data_lama ->> 'foto_path' = pg_temp.f30(1, 'a')
                    from audit_log where tabel = 'cek_outlet_item' and record_id = pg_temp.i30('A', 1)::text order by id desc limit 1),
  'Koreksi tercatat di audit dengan alasan & nilai lama');
-- Koreksi B (foto utama = foto item B) dengan foto baru → jadi foto utama
select pg_temp.cek((select (h ->> 'foto_utama')::boolean and (h -> 'foto_lama') @> to_jsonb(array[pg_temp.f30(1, 'b')])
                    from public.catat_hasil_cek(pg_temp.i30('B', 1), 'sudah_dicek', null, pg_temp.f30(1, 'e'), null, null, null, null, 'Ulang') h),
  'Koreksi B: foto utama = foto item lama → foto_utama true');
select pg_temp.cek((select foto_path from outlet where id = pg_temp.o30(1)) = pg_temp.f30(1, 'e'),
  'Koreksi B: foto baru jadi foto utama outlet');
-- Koreksi tanpa foto baru: foto item dipertahankan
select public.catat_hasil_cek(pg_temp.i30('A', 1), 'tidak_ditemukan', 'Pindah', null, null, null, null, 'GPS mati', 'Salah status');
select pg_temp.cek((select status = 'tidak_ditemukan' and foto_path = pg_temp.f30(1, 'd') and keterangan_gps = 'GPS mati'
                    from cek_outlet_item where id = pg_temp.i30('A', 1)), 'Koreksi tanpa foto: foto item dipertahankan');
select pg_temp.cek((select jsonb_array_length(r) = 2 and r -> 0 -> 'cek' ->> 'nama' in ('Daftar A', 'Daftar B')
                    from public.riwayat_cek_outlet(pg_temp.o30(1)) r), 'riwayat_cek_outlet: 2 hasil cek outlet o1');

-- 30b lanjutan: item yang sudah dicek tidak bisa dihapus dari daftar
select pg_temp.harus_gagal(format($$select public.hapus_item_cek(%L, array[%L]::uuid[])$$, pg_temp.c30('A'), pg_temp.i30('A', 1)),
  '%sudah dicek tidak bisa dihapus%Cek Satu%', 'Hapus item yang sudah dicek ditolak');
select public.hapus_item_cek(pg_temp.c30('A'), array[pg_temp.i30('A', 2)]);
select pg_temp.cek((select array_agg(urutan order by urutan) = array[1, 2] from cek_outlet_item where cek_outlet_id = pg_temp.c30('A')),
  'Hapus item belum: terhapus, urutan dirapikan');

-- Koreksi ke belum → daftar kembali rencana bila tak ada yang dicek
select set_config('uji.cC', public.buat_cek_outlet('Daftar C', '2026-11-11', array[pg_temp.o30(2), pg_temp.o30(3)])::text, true);
select pg_temp.harus_gagal(format($$select public.hapus_item_cek(%L, array[%L, %L]::uuid[])$$, pg_temp.c30('C'),
  pg_temp.i30('C', 2), pg_temp.i30('C', 3)), '%minimal berisi 1 outlet%', 'Hapus semua item ditolak');
select public.catat_hasil_cek(pg_temp.i30('C', 2), 'sudah_dicek', null, pg_temp.f30(2, 'f'), null, null, null, null);
select pg_temp.cek((select status from cek_outlet where id = pg_temp.c30('C')) = 'berjalan', 'Daftar C berjalan');
select pg_temp.cek((select (h -> 'foto_lama') = to_jsonb(array[pg_temp.f30(2, 'f')])
                    from public.catat_hasil_cek(pg_temp.i30('C', 2), 'belum', null, null, null, null, null, null, 'Salah tekan') h),
  'Koreksi ke belum: foto item dikembalikan sebagai kandidat');
select pg_temp.cek((select status = 'belum' and foto_path is null and dicek_pada is null and dicek_oleh is null
                    from cek_outlet_item where id = pg_temp.i30('C', 2))
               and (select status from cek_outlet where id = pg_temp.c30('C')) = 'rencana',
  'Koreksi ke belum: hasil dikosongkan, daftar kembali rencana');
select pg_temp.cek(public.foto_masih_dipakai(pg_temp.f30(2, 'f')), 'Foto item yang dikosongkan masih foto utama outlet → dipakai');

-- 30f. Selesai mengunci
select public.selesaikan_cek(pg_temp.c30('A'));
select pg_temp.cek((select status from cek_outlet where id = pg_temp.c30('A')) = 'selesai', 'Selesaikan: status selesai');
select pg_temp.harus_gagal(format($$select public.catat_hasil_cek(%L, 'tutup', null, null, null, null, null, null, 'x')$$, pg_temp.i30('A', 1)),
  '%sudah selesai%', 'Selesai: catat/koreksi ditolak');
select pg_temp.harus_gagal(format($$select public.tambah_outlet_cek(%L, array[%L]::uuid[])$$, pg_temp.c30('A'), pg_temp.o30(2)),
  '%sudah selesai%', 'Selesai: tambah outlet ditolak');
select pg_temp.harus_gagal(format($$select public.simpan_urutan_cek(%L, array[%L, %L]::uuid[])$$, pg_temp.c30('A'),
  pg_temp.i30('A', 3), pg_temp.i30('A', 1)), '%sudah selesai%', 'Selesai: ubah urutan ditolak');
select pg_temp.harus_gagal(format($$select public.ubah_cek_outlet(%L, 'X', '2026-11-12')$$, pg_temp.c30('A')),
  '%sudah selesai%', 'Selesai: ubah nama ditolak');
select pg_temp.harus_gagal(format($$select public.selesaikan_cek(%L)$$, pg_temp.c30('A')), '%sudah selesai%', 'Selesaikan dua kali ditolak');
select public.buka_kembali_cek(pg_temp.c30('A'));
select pg_temp.cek((select status from cek_outlet where id = pg_temp.c30('A')) = 'berjalan', 'Buka kembali: berjalan (ada yang dicek)');
select pg_temp.harus_gagal(format($$select public.buka_kembali_cek(%L)$$, pg_temp.c30('A')), '%belum selesai%', 'Buka kembali daftar aktif ditolak');
select public.ubah_cek_outlet(pg_temp.c30('A'), 'Daftar A2', '2026-11-12');
select pg_temp.cek((select nama = 'Daftar A2' and tanggal_rencana = '2026-11-12' from cek_outlet where id = pg_temp.c30('A')), 'Ubah nama & tanggal');

-- 30g. Hapus daftar
select pg_temp.harus_gagal(format($$select public.hapus_cek_outlet(%L)$$, pg_temp.c30('A')),
  '%sudah punya hasil cek tidak bisa dihapus%', 'Hapus daftar yang sudah ada cek ditolak');
select public.hapus_cek_outlet(pg_temp.c30('C'));
select pg_temp.cek(not exists (select 1 from cek_outlet where id = pg_temp.c30('C'))
               and not exists (select 1 from cek_outlet_item where cek_outlet_id = pg_temp.c30('C')), 'Hapus daftar tanpa hasil cek: terhapus beserta item');
select pg_temp.cek((select alasan = 'Hapus daftar cek' from audit_log where tabel = 'cek_outlet' and aksi = 'DELETE'
                    and record_id = pg_temp.c30('C')::text), 'Hapus daftar tercatat di audit');

-- 30h. Tulis langsung ditolak; motoris & anon ditolak
select pg_temp.harus_gagal(format($$update cek_outlet_item set status = 'tutup', dicek_pada = now() where id = %L$$, pg_temp.i30('A', 3)),
  '%permission denied%', 'Admin: update langsung cek_outlet_item ditolak');
select pg_temp.harus_gagal($$insert into cek_outlet (nama, tanggal_rencana) values ('Liar', '2026-11-09')$$,
  '%permission denied%', 'Admin: insert langsung cek_outlet ditolak');
select pg_temp.harus_gagal(format($$delete from cek_outlet where id = %L$$, pg_temp.c30('A')), '%permission denied%', 'Admin: delete langsung ditolak');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.cek((select count(*) from cek_outlet) = 0 and (select count(*) from cek_outlet_item) = 0, 'Motoris tidak melihat cek outlet');
select pg_temp.harus_gagal(format($$select public.buat_cek_outlet('X', '2026-11-09', array[%L]::uuid[])$$, pg_temp.o30(1)), '%Akses ditolak%', 'Motoris: buat ditolak');
select pg_temp.harus_gagal(format($$select public.ubah_cek_outlet(%L, 'X', '2026-11-09')$$, pg_temp.c30('A')), '%Akses ditolak%', 'Motoris: ubah ditolak');
select pg_temp.harus_gagal(format($$select public.tambah_outlet_cek(%L, '{}')$$, pg_temp.c30('A')), '%Akses ditolak%', 'Motoris: tambah ditolak');
select pg_temp.harus_gagal(format($$select public.hapus_item_cek(%L, '{}')$$, pg_temp.c30('A')), '%Akses ditolak%', 'Motoris: hapus item ditolak');
select pg_temp.harus_gagal(format($$select public.simpan_urutan_cek(%L, '{}')$$, pg_temp.c30('A')), '%Akses ditolak%', 'Motoris: urutan ditolak');
select pg_temp.harus_gagal(format($$select public.catat_hasil_cek(%L, 'tutup', null, null, null, null, null, null)$$, gen_random_uuid()), '%Akses ditolak%', 'Motoris: catat ditolak');
select pg_temp.harus_gagal(format($$select public.selesaikan_cek(%L)$$, pg_temp.c30('A')), '%Akses ditolak%', 'Motoris: selesaikan ditolak');
select pg_temp.harus_gagal(format($$select public.buka_kembali_cek(%L)$$, pg_temp.c30('A')), '%Akses ditolak%', 'Motoris: buka kembali ditolak');
select pg_temp.harus_gagal(format($$select public.hapus_cek_outlet(%L)$$, pg_temp.c30('A')), '%Akses ditolak%', 'Motoris: hapus daftar ditolak');
select pg_temp.harus_gagal($$select public.foto_masih_dipakai('x')$$, '%Akses ditolak%', 'Motoris: foto_masih_dipakai ditolak');
select pg_temp.harus_gagal($$select public.daftar_cek_outlet()$$, '%Akses ditolak%', 'Motoris: daftar_cek_outlet ditolak');
select pg_temp.harus_gagal(format($$select public.detail_cek_outlet(%L)$$, pg_temp.c30('A')), '%Akses ditolak%', 'Motoris: detail_cek_outlet ditolak');
select pg_temp.harus_gagal(format($$select public.riwayat_cek_outlet(%L)$$, pg_temp.o30(1)), '%Akses ditolak%', 'Motoris: riwayat_cek_outlet ditolak');
reset role;
set local role anon;
select pg_temp.harus_gagal($$select public.daftar_cek_outlet()$$, '%permission denied%', 'Anon: daftar_cek_outlet ditolak');
select pg_temp.harus_gagal(format($$select public.catat_hasil_cek(%L, 'tutup', null, null, null, null, null, null)$$, gen_random_uuid()),
  '%permission denied%', 'Anon: catat_hasil_cek ditolak');
select pg_temp.cek((select count(*) from cek_outlet) = 0, 'Anon: tidak melihat cek_outlet');
select pg_temp.harus_gagal($$insert into cek_outlet (nama, tanggal_rencana) values ('Liar', '2026-11-09')$$, '%permission denied%', 'Anon: insert cek_outlet ditolak');
reset role;
rollback;

-- 31. Sesi aktif & audit log (0031, PRD 4.17, keputusan No. 38)
-- Admin a1 (pemanggil) & a31 (admin lain), motoris b1 Budi, b2 Cici, b331 Dodi. Semua di-rollback.
create or replace function pg_temp.cek(kondisi boolean, nama text) returns void language plpgsql as $$
begin
  if not coalesce(kondisi, false) then raise exception 'GAGAL: %', nama; end if;
  raise notice 'OK  %', nama;
end $$;
create or replace function pg_temp.harus_gagal(p_sql text, p_pola text, p_nama text) returns void language plpgsql as $$
declare v_pesan text; v_kode text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_pesan = message_text, v_kode = returned_sqlstate;
  end;
  if v_pesan is null then raise exception 'GAGAL: % (diterima)', p_nama; end if;
  if v_pesan not like p_pola then raise exception 'GAGAL: % — pesan: % (%)', p_nama, v_pesan, v_kode; end if;
  raise notice 'OK  %', p_nama;
end $$;
-- Ganti pengguna JWT (sub + session_id) di transaksi berjalan.
create or replace function pg_temp.jadi31(p_sub text, p_sesi text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '', true),
         set_config('request.jwt.claims', jsonb_build_object('sub', p_sub, 'session_id', p_sesi,
           'email', case p_sub when '00000000-0000-0000-0000-0000000000b1' then 'budi@cws.test' else 'admin@cws.test' end)::text, true);
$$;
create or replace function pg_temp.r31(k text) returns bigint language sql stable as $$ select current_setting('uji.r' || k)::bigint $$;

begin;
-- Data (superuser)
insert into auth.users (id, email, raw_app_meta_data) values
 ('00000000-0000-0000-0000-0000000031a1', 'admin31@cws.test', '{"role":"admin","nama":"Admin Tiga Satu"}'),
 ('00000000-0000-0000-0000-0000000031b3', 'dodi31@cws.test',  '{"role":"motoris","nama":"Dodi","id_karyawan":"KRY031"}');
update public.profiles set status = 'aktif'
  where id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2');
delete from public.login_kunci;
delete from public.sesi_aktif;
delete from auth.sessions;
insert into public.sesi_aktif (user_id, session_id, dibuat_pada, terakhir_aktif, kedaluwarsa_pada, user_agent, ip) values
 ('00000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-0000000031a1', now() - interval '1 hour', now(), now() + interval '7 hours', 'Mozilla/5.0 (Windows NT 10.0) Chrome/130', '10.0.0.1'),
 ('00000000-0000-0000-0000-0000000031a1', 'aaaaaaaa-0000-0000-0000-0000000031a2', now() - interval '2 hours', now(), now() + interval '6 hours', 'Laptop', null),
 ('00000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-0000000031b1', now() - interval '3 hours', now(), now() + interval '5 hours', 'Mozilla/5.0 (Linux; Android 14) Chrome/130', '10.0.0.2'),
 ('00000000-0000-0000-0000-0000000000b2', 'bbbbbbbb-0000-0000-0000-0000000031b2', now() - interval '9 hours', now() - interval '1 hour', now() - interval '1 minute', 'HP Cici', null);
insert into auth.sessions (id, user_id) values
 ('aaaaaaaa-0000-0000-0000-0000000031a1', '00000000-0000-0000-0000-0000000000a1'),
 ('aaaaaaaa-0000-0000-0000-0000000031a2', '00000000-0000-0000-0000-0000000031a1'),
 ('bbbbbbbb-0000-0000-0000-0000000031b1', '00000000-0000-0000-0000-0000000000b1'),
 ('bbbbbbbb-0000-0000-0000-0000000031b2', '00000000-0000-0000-0000-0000000000b2'),
 ('bbbbbbbb-0000-0000-0000-0000000031b3', '00000000-0000-0000-0000-0000000031b3');
insert into auth.refresh_tokens (token, user_id, session_id) values
 ('t-b1', '00000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-0000000031b1'),
 ('t-b3', '00000000-0000-0000-0000-0000000031b3', 'bbbbbbbb-0000-0000-0000-0000000031b3');

-- Baris audit terkendali (oleh admin a31): r1 UPDATE target, r2 INSERT harga, r3 DELETE slip.
select set_config('uji.periode31', (select id::text from public.periode_kpi order by tahun, bulan limit 1), true);
select set_config('uji.produk31', (select id::text from public.produk where kode = 'DSP'), true);
with x as (
  insert into public.audit_log (tabel, record_id, aksi, data_lama, data_baru, alasan, oleh, waktu)
  values ('target_kpi', 'T-31-1', 'UPDATE',
          jsonb_build_object('karyawan_id', '00000000-0000-0000-0000-0000000000b1', 'periode_id', current_setting('uji.periode31'), 'omset', 50, 'hk', 22),
          jsonb_build_object('karyawan_id', '00000000-0000-0000-0000-0000000000b1', 'periode_id', current_setting('uji.periode31'), 'omset', 60, 'hk', 22),
          'Koreksi target Uji31', '00000000-0000-0000-0000-0000000031a1', '2026-11-05 23:30:00+07')
  returning id)
select set_config('uji.r1', id::text, true) from x;
with x as (
  insert into public.audit_log (tabel, record_id, aksi, data_lama, data_baru, alasan, oleh, waktu)
  values ('produk_harga', 'H-31-1', 'INSERT', null,
          jsonb_build_object('berlaku_mulai', '2026-11-01', 'harga', 15000, 'produk_id', current_setting('uji.produk31')),
          null, '00000000-0000-0000-0000-0000000031a1', '2026-11-06 00:10:00+07')
  returning id)
select set_config('uji.r2', id::text, true) from x;
with x as (
  insert into public.audit_log (tabel, record_id, aksi, data_lama, data_baru, alasan, oleh, waktu)
  values ('slip_gaji', 'S-31-1', 'DELETE',
          jsonb_build_object('karyawan_id', '00000000-0000-0000-0000-0000000000b1', 'bulan', 10, 'tahun', 2026, 'total', 1000000),
          null, 'Hapus slip uji31', '00000000-0000-0000-0000-0000000031a1', '2026-11-06 10:00:00+07')
  returning id)
select set_config('uji.r3', id::text, true) from x;

-- 31a. Anon & motoris ditolak
set local role anon;
select pg_temp.harus_gagal($$select public.daftar_sesi_aktif()$$, '%permission denied%', 'Anon: daftar_sesi_aktif ditolak');
select pg_temp.harus_gagal($$select public.paksa_logout('00000000-0000-0000-0000-0000000000b1', 'alasan uji')$$, '%permission denied%', 'Anon: paksa_logout ditolak');
select pg_temp.harus_gagal($$select public.paksa_logout_semua('alasan uji')$$, '%permission denied%', 'Anon: paksa_logout_semua ditolak');
select pg_temp.harus_gagal($$select public.paksa_logout_karyawan('00000000-0000-0000-0000-0000000000b1', 'nonaktif')$$, '%permission denied%', 'Anon: paksa_logout_karyawan ditolak');
select pg_temp.harus_gagal($$select public.daftar_audit()$$, '%permission denied%', 'Anon: daftar_audit ditolak');
select pg_temp.harus_gagal(format($$select public.detail_audit(%s)$$, pg_temp.r31('1')), '%permission denied%', 'Anon: detail_audit ditolak');
reset role;

set local role authenticated;
select pg_temp.jadi31('00000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-0000000031b1');
select pg_temp.harus_gagal($$select public.daftar_sesi_aktif()$$, '%Akses ditolak%', 'Motoris: daftar_sesi_aktif ditolak');
select pg_temp.harus_gagal($$select public.paksa_logout('00000000-0000-0000-0000-0000000000b2', 'alasan uji')$$, '%Akses ditolak%', 'Motoris: paksa_logout ditolak');
select pg_temp.harus_gagal($$select public.paksa_logout_semua('alasan uji')$$, '%Akses ditolak%', 'Motoris: paksa_logout_semua ditolak');
select pg_temp.harus_gagal($$select public.paksa_logout_karyawan('00000000-0000-0000-0000-0000000000b2', 'nonaktif')$$, '%Akses ditolak%', 'Motoris: paksa_logout_karyawan ditolak');
select pg_temp.harus_gagal($$select public.daftar_audit()$$, '%Akses ditolak%', 'Motoris: daftar_audit ditolak');
select pg_temp.harus_gagal(format($$select public.detail_audit(%s)$$, pg_temp.r31('1')), '%Akses ditolak%', 'Motoris: detail_audit ditolak');
select pg_temp.harus_gagal($$select public._paksa_logout_internal('00000000-0000-0000-0000-0000000000b2', 'x')$$, '%permission denied%', 'Authenticated: _paksa_logout_internal ditolak');
select pg_temp.harus_gagal($$select public._label_audit('x', null, '{}')$$, '%permission denied%', 'Authenticated: _label_audit ditolak');
select pg_temp.cek((select count(*) from public.audit_log) = 0, 'Motoris: audit_log tidak terbaca');

-- 31b. Daftar sesi aktif (admin a1)
select pg_temp.jadi31('00000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-0000000031a1');
select pg_temp.cek(jsonb_array_length(public.daftar_sesi_aktif()) = 3, 'Daftar sesi: 3 sesi aktif');
select pg_temp.cek(not exists (select 1 from jsonb_array_elements(public.daftar_sesi_aktif()) e
                               where e ->> 'user_id' = '00000000-0000-0000-0000-0000000000b2'), 'Daftar sesi: sesi kedaluwarsa tidak tampil');
select pg_temp.cek((select count(*) filter (where (e ->> 'sesi_saya')::boolean) = 1
                       and bool_or((e ->> 'sesi_saya')::boolean and e ->> 'user_id' = '00000000-0000-0000-0000-0000000000a1')
                    from jsonb_array_elements(public.daftar_sesi_aktif()) e), 'Daftar sesi: hanya sesi pemanggil bertanda sesi_saya');
select pg_temp.cek((select e ->> 'role' = 'admin' and e ->> 'ip' = '10.0.0.1'
                    from jsonb_array_elements(public.daftar_sesi_aktif()) with ordinality t(e, n) where n = 1), 'Daftar sesi: admin di atas, IP tanpa netmask');
select pg_temp.cek((select e ->> 'id_karyawan' = 'KRY001' and e ->> 'nama' is not null
                    from jsonb_array_elements(public.daftar_sesi_aktif()) e
                    where e ->> 'user_id' = '00000000-0000-0000-0000-0000000000b1'), 'Daftar sesi: memuat nama & id_karyawan');

-- 31c. Paksa logout satu user
select pg_temp.harus_gagal($$select public.paksa_logout('00000000-0000-0000-0000-0000000000b1', null)$$, '%Alasan wajib%', 'Paksa logout: tanpa alasan ditolak');
select pg_temp.harus_gagal($$select public.paksa_logout('00000000-0000-0000-0000-0000000000b1', ' ab ')$$, '%Alasan wajib%', 'Paksa logout: alasan < 3 karakter ditolak');
select pg_temp.harus_gagal($$select public.paksa_logout('00000000-0000-0000-0000-0000000000a1', 'alasan uji')$$, '%akun sendiri%', 'Paksa logout: diri sendiri ditolak');
select pg_temp.harus_gagal(format($$select public.paksa_logout(%L, 'alasan uji')$$, gen_random_uuid()), '%tidak ditemukan%', 'Paksa logout: pengguna tidak ada ditolak');
select pg_temp.cek((public.paksa_logout('00000000-0000-0000-0000-0000000000b1', ' HP hilang ') ->> 'sesi_auth_dihapus')::int = 1, 'Paksa logout Budi: 1 sesi Auth dihapus');
select pg_temp.cek(not exists (select 1 from public.sesi_aktif where user_id = '00000000-0000-0000-0000-0000000000b1'), 'Paksa logout: baris sesi_aktif terhapus');
reset role;
select pg_temp.cek(not exists (select 1 from auth.sessions where user_id = '00000000-0000-0000-0000-0000000000b1')
               and not exists (select 1 from auth.refresh_tokens where token = 't-b1'), 'Paksa logout: auth.sessions & refresh token terhapus');
select pg_temp.cek(exists (select 1 from auth.sessions where user_id = '00000000-0000-0000-0000-0000000000a1'), 'Paksa logout: sesi admin pemanggil tidak tersentuh');
select pg_temp.cek((select count(*) = 1 and bool_and(aksi = 'DELETE' and alasan = 'HP hilang' and oleh = '00000000-0000-0000-0000-0000000000a1'
                       and data_lama ->> 'session_id' = 'bbbbbbbb-0000-0000-0000-0000000031b1' and (data_lama ->> 'sesi_auth_dihapus')::int = 1
                       and data_baru is null)
                    from public.audit_log where tabel = 'sesi_aktif' and record_id = '00000000-0000-0000-0000-0000000000b1'),
                   'Paksa logout tercatat di audit (DELETE, alasan di-trim, oleh admin, baris lama)');
set local role authenticated;
select pg_temp.jadi31('00000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-0000000031b1');
select pg_temp.cek((select not valid and alasan = 'tidak_ada' from public.cek_sesi()), 'Setelah paksa logout cek_sesi Budi tidak valid');
-- Login & perpanjang biasa tidak dicatat di audit
select public.daftarkan_sesi('HP baru', null);
select public.perpanjang_sesi();
select public.akhiri_sesi();
select public.daftarkan_sesi('HP baru', null);
reset role;
select pg_temp.cek((select count(*) from public.audit_log where tabel = 'sesi_aktif') = 1, 'Login/perpanjang/logout biasa tidak dicatat di audit');
set local role authenticated;
select pg_temp.jadi31('00000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-0000000031a1');
select pg_temp.cek((public.paksa_logout('00000000-0000-0000-0000-0000000000b1', 'HP hilang lagi') ->> 'sesi_auth_dihapus')::int = 0, 'Paksa logout: sesi aplikasi tanpa sesi Auth tetap bisa');
select pg_temp.harus_gagal($$select public.paksa_logout('00000000-0000-0000-0000-0000000000b1', 'alasan uji')$$, '%tidak punya sesi aktif%', 'Paksa logout: user tanpa sesi ditolak');

-- 31d. Paksa logout semua (default motoris saja)
select pg_temp.harus_gagal($$select public.paksa_logout_semua('')$$, '%Alasan wajib%', 'Paksa semua: tanpa alasan ditolak');
select pg_temp.cek((public.paksa_logout_semua('Ganti shift') ->> 'jumlah')::int = 2, 'Paksa semua: 2 motoris (sesi kedaluwarsa & sesi Auth saja ikut)');
reset role;
select pg_temp.cek(not exists (select 1 from auth.sessions s join public.profiles p on p.id = s.user_id where p.role = 'motoris')
               and not exists (select 1 from public.sesi_aktif s join public.profiles p on p.id = s.user_id where p.role = 'motoris'),
                   'Paksa semua: tidak ada sesi motoris tersisa');
select pg_temp.cek((select count(*) from auth.sessions where user_id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000031a1')) = 2
               and (select count(*) from public.sesi_aktif where user_id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000031a1')) = 2,
                   'Paksa semua (default): admin tidak tersentuh');
select pg_temp.cek((select count(*) from public.audit_log where tabel = 'sesi_aktif' and alasan = 'Ganti shift'
                    and record_id in ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000031b3')) = 2,
                   'Paksa semua: satu baris audit per user');
set local role authenticated;
select pg_temp.jadi31('00000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-0000000031a1');
select pg_temp.cek((public.paksa_logout_semua('Darurat', true) ->> 'jumlah')::int = 1, 'Paksa semua termasuk admin: 1 admin lain');
reset role;
select pg_temp.cek(not exists (select 1 from auth.sessions where user_id = '00000000-0000-0000-0000-0000000031a1')
               and exists (select 1 from auth.sessions where user_id = '00000000-0000-0000-0000-0000000000a1')
               and exists (select 1 from public.sesi_aktif where user_id = '00000000-0000-0000-0000-0000000000a1'),
                   'Paksa semua termasuk admin: pemanggil tetap login');

-- 31e. Paksa logout dari modul Karyawan (reset password / nonaktif)
insert into auth.sessions (id, user_id) values
 ('bbbbbbbb-0000-0000-0000-0000000031c1', '00000000-0000-0000-0000-0000000000b1'),
 ('bbbbbbbb-0000-0000-0000-0000000031c3', '00000000-0000-0000-0000-0000000031b3');
insert into public.sesi_aktif (user_id, session_id, kedaluwarsa_pada)
values ('00000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-0000000031c1', now() + interval '1 hour');
set local role authenticated;
select pg_temp.jadi31('00000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-0000000031a1');
select pg_temp.harus_gagal($$select public.paksa_logout_karyawan('00000000-0000-0000-0000-0000000000b1', 'lain')$$, '%tidak dikenal%', 'Karyawan: jenis tidak dikenal ditolak');
select pg_temp.harus_gagal($$select public.paksa_logout_karyawan('00000000-0000-0000-0000-0000000000a1', 'nonaktif')$$, '%akun sendiri%', 'Karyawan: diri sendiri ditolak');
select pg_temp.cek((public.paksa_logout_karyawan('00000000-0000-0000-0000-0000000000b1', 'reset_password') ->> 'ada_sesi')::boolean, 'Reset password: sesi dihapus');
update public.profiles set status = 'nonaktif' where id = '00000000-0000-0000-0000-0000000031b3';
select pg_temp.cek((public.paksa_logout_karyawan('00000000-0000-0000-0000-0000000031b3', 'nonaktif') ->> 'sesi_auth_dihapus')::int = 1, 'Nonaktif: sesi Auth akun nonaktif tetap dihapus');
select pg_temp.cek(not (public.paksa_logout_karyawan('00000000-0000-0000-0000-0000000000b2', 'nonaktif') ->> 'ada_sesi')::boolean, 'Karyawan: tanpa sesi tidak ditolak');
reset role;
select pg_temp.cek(not exists (select 1 from auth.sessions where user_id in ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000031b3'))
               and not exists (select 1 from public.sesi_aktif where user_id = '00000000-0000-0000-0000-0000000000b1'),
                   'Reset password & nonaktif: auth.sessions & sesi_aktif kosong');
select pg_temp.cek((select count(*) from public.audit_log where tabel = 'sesi_aktif' and alasan = 'Reset password oleh admin'
                    and record_id = '00000000-0000-0000-0000-0000000000b1' and oleh = '00000000-0000-0000-0000-0000000000a1') = 1
               and (select count(*) from public.audit_log where tabel = 'sesi_aktif' and alasan = 'Karyawan dinonaktifkan'
                    and record_id = '00000000-0000-0000-0000-0000000031b3') = 1
               and (select count(*) from public.audit_log where tabel = 'sesi_aktif'
                    and record_id = '00000000-0000-0000-0000-0000000000b2' and alasan = 'Karyawan dinonaktifkan') = 0,
                   'Reset password & nonaktif tercatat di audit (tanpa sesi tidak dicatat)');

-- 31f. daftar_audit
set local role authenticated;
select pg_temp.jadi31('00000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-0000000031a1');
select pg_temp.cek((select (h ->> 'total')::int = 3 and jsonb_array_length(h -> 'baris') = 3
                       and (h -> 'baris' -> 0 ->> 'id')::bigint = pg_temp.r31('3')
                       and (h -> 'baris' -> 2 ->> 'id')::bigint = pg_temp.r31('1')
                       and h -> 'baris' -> 0 ->> 'nama_pengubah' = 'Admin Tiga Satu'
                    from public.daftar_audit(p_oleh => '00000000-0000-0000-0000-0000000031a1') h), 'daftar_audit: filter oleh, total, urut terbaru, nama pengubah');
select pg_temp.cek((select h -> 'baris' -> 2 ->> 'label' = (select nama from public.profiles where id = '00000000-0000-0000-0000-0000000000b1')
                              || ' · ' || (select public.label_periode(bulan, tahun) from public.periode_kpi where id = current_setting('uji.periode31')::uuid)
                       and h -> 'baris' -> 1 ->> 'label' = (select nama from public.produk where kode = 'DSP') || ' · berlaku 01-11-2026'
                       and h -> 'baris' -> 0 ->> 'label' = (select nama from public.profiles where id = '00000000-0000-0000-0000-0000000000b1') || ' · Oktober 2026'
                    from public.daftar_audit(p_oleh => '00000000-0000-0000-0000-0000000031a1') h), 'daftar_audit: label target_kpi / produk_harga / slip_gaji lewat id');
select pg_temp.cek((select (h -> 'baris' -> 2 ->> 'jumlah_kolom_berubah')::int = 1 and h -> 'baris' -> 1 -> 'jumlah_kolom_berubah' = 'null'::jsonb
                    from public.daftar_audit(p_oleh => '00000000-0000-0000-0000-0000000031a1') h), 'daftar_audit: jumlah kolom berubah (UPDATE saja)');
select pg_temp.cek((public.daftar_audit(p_tabel => 'target_kpi', p_oleh => '00000000-0000-0000-0000-0000000031a1') ->> 'total')::int = 1, 'daftar_audit: filter tabel');
select pg_temp.cek((public.daftar_audit(p_oleh => '00000000-0000-0000-0000-0000000031a1', p_dari => '2026-11-06', p_sampai => '2026-11-06') ->> 'total')::int = 2,
                   'daftar_audit: tanggal WIB (00.10 WIB 6 Nov masuk, 23.30 WIB 5 Nov tidak)');
select pg_temp.cek((public.daftar_audit(p_oleh => '00000000-0000-0000-0000-0000000031a1', p_sampai => '2026-11-05') ->> 'total')::int = 1, 'daftar_audit: hanya batas akhir');
select pg_temp.cek((public.daftar_audit(p_oleh => '00000000-0000-0000-0000-0000000031a1', p_dari => '2026-11-07') ->> 'total')::int = 0, 'daftar_audit: hanya batas awal');
select pg_temp.cek((public.daftar_audit(p_oleh => '00000000-0000-0000-0000-0000000031a1', p_cari => 'UJI31') ->> 'total')::int = 2, 'daftar_audit: cari alasan tanpa beda huruf');
select pg_temp.cek((public.daftar_audit(p_oleh => '00000000-0000-0000-0000-0000000031a1', p_cari => ' h-31 ') ->> 'total')::int = 1, 'daftar_audit: cari record_id');
select pg_temp.cek((public.daftar_audit(p_oleh => '00000000-0000-0000-0000-0000000031a1', p_cari => '%') ->> 'total')::int = 0
               and (public.daftar_audit(p_oleh => '00000000-0000-0000-0000-0000000031a1', p_cari => '_') ->> 'total')::int = 0, 'daftar_audit: % dan _ dicari sebagai huruf biasa');
select pg_temp.cek((select (h ->> 'total')::int = 3 and jsonb_array_length(h -> 'baris') = 1 and (h -> 'baris' -> 0 ->> 'id')::bigint = pg_temp.r31('1')
                    from public.daftar_audit(p_oleh => '00000000-0000-0000-0000-0000000031a1', p_hal => 2, p_per_hal => 2) h), 'daftar_audit: paginasi halaman 2');
select pg_temp.cek((select jsonb_array_length(h -> 'baris') = 0 and (h ->> 'total')::int = 3
                    from public.daftar_audit(p_oleh => '00000000-0000-0000-0000-0000000031a1', p_hal => 9) h), 'daftar_audit: halaman di luar jangkauan kosong, total tetap');
select pg_temp.harus_gagal($$select public.daftar_audit(p_per_hal => 0)$$, '%1–100%', 'daftar_audit: per halaman 0 ditolak');
select pg_temp.harus_gagal($$select public.daftar_audit(p_per_hal => 101)$$, '%1–100%', 'daftar_audit: per halaman 101 ditolak');
select pg_temp.harus_gagal($$select public.daftar_audit(p_dari => '2026-11-07', p_sampai => '2026-11-06')$$, '%tidak boleh setelah%', 'daftar_audit: dari > sampai ditolak');
select pg_temp.cek((select count(*) = 2 from jsonb_array_elements(public.daftar_audit() -> 'pengubah') e
                    where e ->> 'id' in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000031a1')), 'daftar_audit: daftar pengubah memuat kedua admin');
select pg_temp.cek((select bool_and(e ->> 'label' is not null)
                    from jsonb_array_elements(public.daftar_audit(p_tabel => 'sesi_aktif') -> 'baris') e), 'daftar_audit: label sesi_aktif = nama pengguna');

-- 31g. detail_audit
select pg_temp.cek((select jsonb_array_length(d -> 'perubahan') = 1
                       and d -> 'perubahan' -> 0 ->> 'kolom' = 'omset'
                       and (d -> 'perubahan' -> 0 ->> 'lama')::int = 50 and (d -> 'perubahan' -> 0 ->> 'baru')::int = 60
                       and d ->> 'alasan' = 'Koreksi target Uji31' and d ->> 'nama_pengubah' = 'Admin Tiga Satu'
                    from public.detail_audit(pg_temp.r31('1')) d), 'detail_audit UPDATE: hanya kolom berubah (lama vs baru)');
select pg_temp.cek((select d -> 'nama_ref' ->> '00000000-0000-0000-0000-0000000000b1' = (select nama from public.profiles where id = '00000000-0000-0000-0000-0000000000b1')
                       and d -> 'nama_ref' ->> current_setting('uji.periode31') like 'Periode KPI %'
                    from public.detail_audit(pg_temp.r31('1')) d), 'detail_audit: nama_ref karyawan & periode');
select pg_temp.cek((select jsonb_array_length(d -> 'perubahan') = 3
                       and d -> 'perubahan' -> 0 ->> 'kolom' = 'produk_id'
                       and d -> 'perubahan' -> 0 -> 'lama' = 'null'::jsonb
                       and d -> 'nama_ref' ->> current_setting('uji.produk31') = (select nama from public.produk where kode = 'DSP')
                    from public.detail_audit(pg_temp.r31('2')) d), 'detail_audit INSERT: semua kolom baru, urut kolom tabel, nama produk');
select pg_temp.cek((select jsonb_array_length(d -> 'perubahan') = 4 and bool_and(e -> 'baru' = 'null'::jsonb)
                    from public.detail_audit(pg_temp.r31('3')) d, jsonb_array_elements(d -> 'perubahan') e group by d), 'detail_audit DELETE: semua kolom lama');
select pg_temp.harus_gagal($$select public.detail_audit(-1)$$, '%tidak ditemukan%', 'detail_audit: id tidak ada ditolak');
reset role;
rollback;

-- 32. Dashboard admin (0032, PRD 4.3): kolom tren & Realtime (data tren diuji di bagian 17, Realtime di bagian 9)
select pg_temp.cek(pg_get_function_result('public.tren_harian_periode(uuid)'::regprocedure)
                   = 'TABLE(tanggal date, call integer, ec_p1 integer, ec_p2 integer, ec_gdp integer, omset integer)',
  'tren_harian_periode: kolom tanggal, call, ec_p1, ec_p2, ec_gdp, omset');
select pg_temp.cek(not has_function_privilege('anon', 'public.tren_harian_periode(uuid)', 'execute')
                   and has_function_privilege('authenticated', 'public.tren_harian_periode(uuid)', 'execute'),
  'tren_harian_periode: anon tidak bisa, authenticated bisa (cek admin di dalam fungsi)');

\echo SEMUA UJI LULUS
