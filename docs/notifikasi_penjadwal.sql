-- =============================================================
-- Penjadwal notifikasi Web Push (Langkah 15b, keputusan No. 31)
-- BUKAN migration: berisi URL & rahasia. Jalankan MANUAL oleh admin di Supabase Dashboard →
-- SQL Editor, langkah demi langkah, SETELAH:
--   1. migration 0028 sudah di-push,
--   2. aplikasi sudah di-deploy dengan env NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
--      VAPID_SUBJECT, CRON_SECRET (lihat docs/operasional.md bagian 6).
-- Ganti <URL_APLIKASI> (mis. https://motoris-cws.vercel.app, TANPA garis miring di akhir) dan
-- <CRON_SECRET> (sama persis dengan env CRON_SECRET di Vercel). Jangan simpan file ini setelah diisi.
--
-- Waktu cron dalam UTC (WIB = UTC+7):
--   bon_siap         08.30 WIB → '30 1 * * 1-5'
--   info_kpi         09.30 WIB → '30 2 * * 1-5'
--   pengingat_rekap  14.00 WIB → '0 7 * * 1-5'
-- =============================================================

-- ---------- Langkah 1. Aktifkan ekstensi (sekali) ----------
-- Bisa juga lewat Dashboard → Database → Extensions: pg_cron dan pg_net.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ---------- Langkah 2. Simpan URL & rahasia di Vault (sekali) ----------
select vault.create_secret('<URL_APLIKASI>', 'notifikasi_url_aplikasi', 'Alamat aplikasi Motoris CWS untuk jadwal notifikasi');
select vault.create_secret('<CRON_SECRET>',  'notifikasi_cron_secret',  'Sama dengan env CRON_SECRET di Vercel');

-- Cek (nilai rahasia jangan ditampilkan di layar bersama):
select name, created_at, updated_at from vault.secrets where name like 'notifikasi_%';

-- Bila URL/rahasia berganti:
-- select vault.update_secret((select id from vault.secrets where name = 'notifikasi_cron_secret'), '<CRON_SECRET_BARU>');
-- select vault.update_secret((select id from vault.secrets where name = 'notifikasi_url_aplikasi'), '<URL_APLIKASI_BARU>');

-- ---------- Langkah 3. Jadwal (sekali; menjalankan ulang cron.schedule dengan nama sama = menimpa) ----------
select cron.schedule(
  'notifikasi-bon-siap',
  '30 1 * * 1-5',
  $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'notifikasi_url_aplikasi') || '/api/notifikasi/jadwal?jenis=bon_siap',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'notifikasi_cron_secret')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);

select cron.schedule(
  'notifikasi-info-kpi',
  '30 2 * * 1-5',
  $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'notifikasi_url_aplikasi') || '/api/notifikasi/jadwal?jenis=info_kpi',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'notifikasi_cron_secret')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);

select cron.schedule(
  'notifikasi-pengingat-rekap',
  '0 7 * * 1-5',
  $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'notifikasi_url_aplikasi') || '/api/notifikasi/jadwal?jenis=pengingat_rekap',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'notifikasi_cron_secret')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);

-- ---------- Melihat jadwal ----------
select jobid, jobname, schedule, active from cron.job where jobname like 'notifikasi-%' order by jobname;

-- ---------- Uji satu kali (tanpa menunggu jadwal) ----------
-- Mengirim SUNGGUHAN ke motoris yang memenuhi syarat hari ini (anti-dobel tetap berlaku:
-- yang sudah dikirimi hari ini tidak dikirimi lagi). Untuk uji ke satu motoris saja, pakai
-- tombol "Kirim notifikasi uji" di menu Karyawan.
select net.http_post(
  url     := (select decrypted_secret from vault.decrypted_secrets where name = 'notifikasi_url_aplikasi') || '/api/notifikasi/jadwal?jenis=bon_siap',
  headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'notifikasi_cron_secret')),
  body    := '{}'::jsonb,
  timeout_milliseconds := 30000
) as request_id;

-- Hasil panggilan (beberapa detik kemudian). Status 200 + JSON
-- {"ok":true,"penerima":..,"terkirim":..,"sudah_dikirim":..,"tanpa_perangkat":..,"gagal":..}.
-- 401 = CRON_SECRET di Vault ≠ env Vercel; 503 = env VAPID/CRON_SECRET belum diisi atau belum redeploy.
select id, status_code, content::text as isi, error_msg, timed_out, created
from net._http_response
order by created desc
limit 20;

-- ---------- Riwayat jadwal ----------
select d.jobid, j.jobname, d.status, d.return_message, d.start_time, d.end_time
from cron.job_run_details d
join cron.job j using (jobid)
where j.jobname like 'notifikasi-%'
order by d.start_time desc
limit 30;

-- Notifikasi yang tercatat terkirim (juga tampil di menu Karyawan admin):
select n.terkirim_pada at time zone 'Asia/Jakarta' as waktu_wib, p.nama, n.jenis, n.tanggal
from public.notifikasi_terkirim n
join public.profiles p on p.id = n.karyawan_id
order by n.terkirim_pada desc
limit 50;

-- ---------- Menghentikan sementara / menghapus jadwal ----------
-- Hentikan sementara (bisa diaktifkan lagi dengan active := true):
-- select cron.alter_job((select jobid from cron.job where jobname = 'notifikasi-info-kpi'), active := false);
-- Hapus:
-- select cron.unschedule('notifikasi-bon-siap');
-- select cron.unschedule('notifikasi-info-kpi');
-- select cron.unschedule('notifikasi-pengingat-rekap');
-- Hapus rahasia (setelah jadwal dihapus):
-- delete from vault.secrets where name in ('notifikasi_url_aplikasi', 'notifikasi_cron_secret');
