# Operasional Aplikasi Motoris CWS

Panduan admin/pengelola: deploy, backup & pemulihan, akun, dan rutinitas harian/bulanan.
Hosting: Vercel Hobby (aplikasi Next.js) + Supabase Free (database, Auth, Storage).
Tidak ada layanan khusus Vercel; aplikasi bisa dipindah ke host Node lain (`npm run build && npm run start`).

---

## 1. Pengaturan awal deploy (sekali)

### 1a. Environment Variables di Vercel
Vercel → proyek → **Settings → Environment Variables** (centang Production, Preview):

| Nama | Isi | Catatan |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_...` | boleh terlihat di browser |
| `SUPABASE_SERVICE_ROLE_KEY` | `sb_secret_...` / service_role | **rahasia**, hanya dipakai server (`src/lib/env-server.ts`, `src/lib/supabase/admin.ts`, keduanya `server-only`) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | kunci publik VAPID | notifikasi (§6); boleh terlihat di browser; dibaca saat **build** |
| `VAPID_PRIVATE_KEY` | kunci privat VAPID | **rahasia** (§6) |
| `VAPID_SUBJECT` | `mailto:<email-admin>` | kontak pengirim untuk layanan push (§6) |
| `CRON_SECRET` | acak ≥ 32 karakter | **rahasia**; sama dengan isi Vault Supabase (§6) |

Setelah mengubah env, lakukan **Redeploy** (env baru hanya berlaku untuk build berikutnya).

### 1b. Supabase Auth untuk alamat Vercel
Aplikasi hanya memakai email + password (tanpa magic link, OAuth, atau tautan reset lewat email;
reset password dilakukan admin). Site URL tetap perlu benar karena dipakai di template email Supabase.

Supabase Dashboard → proyek → **Authentication → URL Configuration**:
1. **Site URL**: `https://<proyek>.vercel.app` → **Save**.
2. **Redirect URLs** → **Add URL**, tambahkan:
   - `https://<proyek>.vercel.app/**`
   - `http://localhost:3000/**` (pengembangan lokal)
   - (opsional, preview Vercel) `https://<proyek>-*-<akun-vercel>.vercel.app/**`
3. **Save**.

Disarankan juga (Authentication → **Sign In / Providers** → Email):
- **Allow new users to sign up**: **OFF** (akun hanya dibuat admin lewat menu Karyawan).
- **Confirm email**: OFF tidak masalah, karena akun dibuat server dengan email sudah terkonfirmasi.

Bila nanti memakai domain sendiri, ganti Site URL dan tambahkan domain itu ke Redirect URLs.

### 1c. Pasang di HP (PWA)
Buka `https://<proyek>.vercel.app` di **Chrome Android** → menu ⋮ → **Tambahkan ke layar utama** /
**Instal aplikasi**. Ikon "Motoris CWS" membuka `/motoris` dalam mode layar penuh.
Service worker (`public/sw.js`) hanya menyimpan aset statis (`/_next/static/*`, `/icons/*`);
halaman dan data selalu diambil dari server, jadi aplikasi tetap butuh internet (draft rekap tetap
tersimpan lokal saat offline).

---

## 2. Deploy ulang

- **Normal:** setiap `git push` ke branch `main` otomatis dideploy Vercel.
- **Manual:** Vercel → Deployments → deployment terakhir → ⋯ → **Redeploy** (perlu setelah mengubah env).
- **Kembali ke versi lama:** Vercel → Deployments → pilih deployment yang baik → ⋯ → **Promote to Production**
  (instan, tanpa build). Perhatikan: migration database tidak ikut mundur.
- **Perubahan database:** migration baru (`supabase/migrations/00xx_*.sql`) dikirim terpisah dan
  **sebelum** kode yang membutuhkannya:
  ```bash
  npx supabase db push --linked
  ```
  lalu push kode. Jangan menjalankan `db reset --linked` / `db pull`.
- Sebelum push: `npm run build` harus lulus.

---

## 3. Backup harian (GitHub Actions)

Workflow `.github/workflows/backup-harian.yml` berjalan setiap hari **02:00 WIB** (19:00 UTC) dan bisa
dijalankan manual: GitHub → **Actions → Backup harian database → Run workflow**.

Isi backup (satu file `backup-YYYY-MM-DD_HHMM.tar.gz.gpg`, disimpan sebagai artifact 30 hari):
- `schema.sql` — skema schema `public` (acuan; pemulihan utama memakai migration).
- `data.sql` — data schema `public` dan `auth` (akun & hash password), tanpa sesi/token/log GoTrue.

Isinya data pribadi, gaji, dan hash password → **dienkripsi gpg AES256**; file polos tidak diunggah.

**Tidak termasuk:** file Storage (PDF slip `slip-gaji`, gambar `aset-slip`). PDF slip bisa dibuat ulang
dari menu Slip Gaji ("Buat ulang PDF"); simpan salinan gambar header/footer/ttd slip di komputer admin.

### 3a. Mengisi secret (sekali)
GitHub → repo → **Settings → Secrets and variables → Actions → New repository secret**:

1. **`SUPABASE_DB_URL`**
   Supabase Dashboard → tombol **Connect** (atas) → **Connection String** → pilih **Session pooler** →
   salin URI, contoh:
   `postgresql://postgres.<ref>:<PASSWORD>@aws-0-<region>.pooler.supabase.com:5432/postgres`
   Ganti `<PASSWORD>` dengan password database (lupa? Project Settings → Database → **Reset database password**;
   bila mengandung karakter `@ : / ? # %`, tulis versi URL-encoded, mis. `@` → `%40`).
   Pakai session pooler (port 5432), bukan transaction pooler (6543); koneksi langsung `db.<ref>.supabase.co`
   hanya IPv6 sehingga tidak bisa dari runner GitHub.
2. **`BACKUP_PASSPHRASE`**
   Buat kalimat sandi panjang acak, mis. di Git Bash:
   ```bash
   openssl rand -base64 32
   ```
   Simpan juga di password manager / tempat aman di luar GitHub. **Tanpa passphrase ini backup tidak bisa dibuka.**

Atau lewat GitHub CLI (diminta menempel nilainya, tidak tersimpan di riwayat shell):
```bash
gh secret set SUPABASE_DB_URL
```
```bash
gh secret set BACKUP_PASSPHRASE
```

Setelah diisi, jalankan workflow sekali secara manual dan pastikan hijau.
Catatan kuota (repo private, gratis): ±2–3 menit Actions per hari, artifact menghitung kuota storage 500 MB.

### 3b. Memulihkan backup
Perlu `gpg` (sudah ada di Git Bash) dan `psql` versi ≥ server (PostgreSQL client 17).

1. **Unduh** artifact: GitHub → Actions → run yang dipilih → bagian Artifacts → unduh (berupa .zip), ekstrak.
2. **Dekripsi & buka**:
   ```bash
   gpg --output backup.tar.gz --decrypt backup-YYYY-MM-DD_HHMM.tar.gz.gpg
   ```
   ```bash
   tar -xzf backup.tar.gz
   ```
   Hasil: `schema.sql`, `data.sql`. Hapus file polos setelah selesai.
3. **Siapkan database tujuan** — sebaiknya **proyek Supabase baru** (atau Supabase lokal untuk uji),
   bukan menimpa proyek yang sedang dipakai:
   ```bash
   npx supabase link --project-ref <ref-baru>
   ```
   ```bash
   npx supabase db push --linked
   ```
   (Migration membuat skema, fungsi, RLS, trigger `auth.users`, dan bucket Storage.)
4. **Kosongkan data awal** yang diisi migration (produk awal, setting, dll.) agar tidak bentrok:
   ```bash
   psql "$DB_URL_BARU" -v ON_ERROR_STOP=1 -c "do \$\$ declare r record; begin for r in select tablename from pg_tables where schemaname = 'public' loop execute format('truncate table public.%I restart identity cascade', r.tablename); end loop; end \$\$;"
   ```
5. **Isi data** (trigger dimatikan sementara agar audit/penjaga tidak berjalan ulang; satu transaksi):
   ```bash
   psql "$DB_URL_BARU" --single-transaction -v ON_ERROR_STOP=1 -c "set session_replication_role = replica" -f data.sql
   ```
   `$DB_URL_BARU` = URI session pooler proyek baru. Bila galat, seluruh transaksi batal; perbaiki lalu ulangi langkah 4–5.
6. **Cek cepat**:
   ```bash
   psql "$DB_URL_BARU" -c "select count(*) from public.profiles" -c "select count(*) from public.rekap_harian" -c "select count(*) from auth.users"
   ```
7. Arahkan aplikasi ke proyek baru: ganti 3 env di Vercel (§1a) → Redeploy; atur Auth URL proyek baru (§1b);
   unggah ulang aset slip (Setting → Aset slip). Semua pengguna login ulang (sesi tidak dipulihkan);
   password tetap sama.

**Uji pemulihan** (disarankan tiap bulan) ke Supabase lokal (butuh Docker):
`npx supabase start` (otomatis menjalankan migration), lalu langkah 4–6 dengan
`DB_URL_BARU=postgresql://postgres:postgres@127.0.0.1:54322/postgres`.

`schema.sql` dipakai untuk membandingkan skema produksi dengan migration
(mis. bila ada perubahan manual lewat SQL Editor), bukan untuk dijalankan langsung.

---

## 4. Reset password motoris

1. Admin → **Karyawan** → cari motoris → menu ⋯ di barisnya → **Reset password** → konfirmasi.
2. Dialog menampilkan **password sementara** → tombol salin → berikan langsung ke motoris
   (pesan pribadi / lisan; jangan di grup). Password ini tidak bisa dilihat lagi setelah dialog ditutup —
   bila hilang, reset ulang.
3. Sesi lama motoris diputus. Saat login dengan password sementara, motoris **wajib mengganti password**.

Lainnya:
- **"Akun terkunci"**: setelah 5 kali gagal login, akun terkunci 5 menit lalu bisa dicoba lagi (tidak perlu reset).
- **Motoris keluar kerja**: menu ⋯ → **Nonaktifkan** (akun diblokir, data tetap ada). Jangan hapus karyawan.
- **Lupa password admin**: admin lain mereset dari menu Karyawan. Bila tidak ada admin lain, pengelola
  teknis menjalankan di Supabase → **SQL Editor** (ganti email & password sementara; jangan pakai
  "Send password recovery" — aplikasi tidak punya halaman tautan reset):
  ```sql
  update auth.users set encrypted_password = extensions.crypt('PasswordSementara123', extensions.gen_salt('bf'))
  where email = 'admin@contoh.com';
  update public.profiles set wajib_ganti_password = true where email = 'admin@contoh.com';
  ```
  Lalu login dan ganti password.

---

## 5. Rutinitas admin

### Harian (Senin–Jumat)
| Kapan | Menu | Langkah |
|---|---|---|
| Pagi, sebelum motoris berangkat (idealnya sebelum 08.30) | **Bon Stok → Bon awal** | Pilih tanggal hari ini → **Generate bon awal** untuk motoris yang bekerja. Periksa ringkasan "sudah/belum bon". Generate ulang tidak menimpa bon yang sudah ada. Notifikasi "Bon stok hari ini sudah siap" terkirim 08.30; bila generate setelah 08.30, notifikasi langsung terkirim saat generate (§6). |
| Siang (bila perlu) | **Bon Stok → Per karyawan** | Tambah penambahan stok; motoris tanpa bon tidak bisa mengisi QTY rekap. |
| Sore | **Dashboard** | Cek kartu "Belum rekap hari ini"; ingatkan motoris yang belum. |
| Sore, setelah semua rekap masuk | **Bon Stok → Sisa pembawaan** | Isi sisa barang yang dibawa pulang. |
| Sore | **Laporan → Setoran harian** | Pratinjau → periksa angka & pecahan → **Cetak** (A4 landscape, 2 salinan). Cetak setoran **rokok mengunci rekap tanggal itu**; koreksi setelahnya perlu **Buka kunci** dulu. Cetakan lama bisa dilihat dari riwayat (tanda "berubah" bila rekap berubah sesudah dicetak). |
| Sore | **Laporan → Cetak stok** | Cetak stok harian bila diperlukan. |
| Bila ada salah input | **Rekap Harian** | Koreksi / tambah rekap terlewat / hapus — alasan wajib, tercatat di audit. |

### Awal periode KPI
1. **Periode KPI**: **Tambah periode** / periksa tanggal mulai–selesai & HK → menu ⋯ → **Jadikan aktif**
   (periode aktif lain otomatis nonaktif).
2. **Target KPI**: isi target per motoris (bisa **Salin** dari periode lalu atau impor CSV) — semua bilangan bulat.
3. **Setting → Aturan insentif**: pakai default atau buat aturan khusus periode ini.
4. **Setting → Parameter gaji**: ubah hanya bila ada perubahan (berlaku mulai periode tertentu, tidak mundur).

### Akhir periode KPI (setelah hari kerja terakhir)
1. Pastikan semua rekap periode lengkap (Rekap Harian, Dashboard).
2. **Realisasi KPI** → **Hitung ulang periode** (wajib bila aturan insentif/KPI penentu diubah); override hanya bila perlu, dengan alasan.
3. **Insentif** → pilih periode → pilih "Semua motoris" → **Generate** → periksa ringkasan
   (bila ada yang kedaluwarsa: **Generate ulang yang belum dibayar**).
4. **Periode KPI** → menu ⋯ → **Edit** → Status **Ditutup** → simpan. Periode ditutup mengunci rekap, stok, target, dan realisasi;
   bila masih ada koreksi, buka kembali periode, koreksi, hitung ulang, generate ulang insentif, tutup lagi.

### Gaji bulanan (periode gaji default 16 bulan lalu – 15, dibayar tanggal 30 / 28 Feb)
1. **Slip Gaji** → kartu periode gaji: periksa tanggal & HK (ubah bila perlu).
2. **Generate** → periksa peringatan (insentif bulan lalu belum di-generate, dll.).
   Slip bulan X memuat insentif periode KPI X−1.
3. **Ubah draft** untuk penyesuaian (kasbon, potongan, HK manual) → **Pratinjau PDF**.
4. **Finalkan** (bisa banyak sekaligus). Salah? **Batal final** lalu ubah lagi.
5. Setelah ditransfer: **Tandai dibayar** → PDF slip dibuat dan tersimpan; motoris bisa mengunduh di menu Akun.
   Insentif yang ikut slip otomatis tercatat dibayar lewat slip; bila insentif dibayar terpisah,
   tandai di menu **Insentif** sebelum generate slip.
6. **Laporan → Insentif & gaji**: ekspor Excel/PDF untuk arsip kantor.

### Bulanan (pengelola teknis)
- Cek **GitHub → Actions**: backup harian hijau; unduh satu backup dan lakukan uji pemulihan (§3b).
- Cek Supabase Dashboard → **Usage** (batas Free: database 500 MB, storage 1 GB).
- Proyek Supabase Free dijeda bila tidak dipakai seminggu; pemakaian harian aplikasi mencegahnya.
  Bila terjeda: Dashboard → **Restore project**.

---

## 6. Notifikasi Web Push (Langkah 15b, keputusan No. 31)

| Jenis | Kapan (Senin–Jumat) | Penerima | Diketuk membuka |
|---|---|---|---|
| Bon stok hari ini sudah siap | 08.30 WIB; bila bon hari ini di-generate setelah 08.30 → saat generate | motoris aktif yang punya bon hari itu | Stok |
| Informasi KPI | 09.30 WIB | motoris aktif yang punya bon hari itu, hari ini dalam periode aktif | KPI |
| Jangan lupa isi rekapan harian | 14.00 WIB | motoris aktif dengan bon hari ini, belum rekap, setoran rokok belum dicetak | Rekap |

Semua penerima harus menyalakan notifikasi di **Akun → Notifikasi** (sakelar). Setiap jenis paling banyak
sekali per motoris per hari (tabel `notifikasi_terkirim`). Penjadwal: pg_cron + pg_net Supabase memanggil
`POST /api/notifikasi/jadwal?jenis=...` dengan `Authorization: Bearer <CRON_SECRET>` (bukan Vercel Cron).

### 6a. Aktivasi (sekali, urut)
1. **Migration**: `npx supabase db push --linked` (0028).
2. **Kunci VAPID** (sekali; jangan diganti kecuali bocor — mengganti kunci membuat semua motoris harus
   menyalakan notifikasi lagi):
   ```bash
   npx web-push generate-vapid-keys
   ```
   Hasil "Public Key" → `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, "Private Key" → `VAPID_PRIVATE_KEY`.
3. **CRON_SECRET** (acak 64 karakter heks):
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
4. **Env**: isi `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:<email-admin>`),
   `CRON_SECRET` di `.env.local` (lokal) dan di Vercel → Settings → Environment Variables (**Production**),
   lalu **Redeploy** (kunci publik ikut di-build ke halaman).
5. **Uji perangkat**: login motoris di HP (Chrome Android; iPhone: pasang ke layar utama dulu, iOS 16.4+)
   → **Akun → Notifikasi** → nyalakan → izinkan. Admin: **Karyawan** → ⋯ pada motoris itu →
   **Kirim notifikasi uji** (angka di kanan = jumlah perangkat terdaftar). Notifikasi uji tidak dicatat.
6. **Penjadwal**: buka `docs/notifikasi_penjadwal.sql`, isi `<URL_APLIKASI>` & `<CRON_SECRET>`, jalankan
   langkah 1–3 di Supabase → SQL Editor. Uji sekali dengan perintah "Uji satu kali" di file itu, lalu lihat
   `net._http_response` (harus 200).

### 6b. Uji lokal
Service worker hanya aktif di build produksi:
```bash
npm run build
```
```bash
npm run start
```
Buka `http://localhost:3000` di Chrome (localhost dianggap aman untuk push), login motoris, nyalakan notifikasi,
lalu panggil jadwal secara manual (ganti `<CRON_SECRET>`):
```bash
curl -X POST -H "Authorization: Bearer <CRON_SECRET>" "http://localhost:3000/api/notifikasi/jadwal?jenis=bon_siap"
```
Balasan JSON: `penerima`, `terkirim`, `sudah_dikirim` (sudah dikirim hari ini), `tanpa_perangkat`
(motoris belum menyalakan notifikasi), `gagal`. 401 = rahasia salah; 503 = env belum diisi.

### 6c. Masalah umum
- **Motoris tidak menerima**: cek di **Karyawan** jumlah perangkatnya (0 = belum menyalakan / langganan
  kedaluwarsa dan sudah dihapus otomatis); minta motoris membuka **Akun → Notifikasi** dan menyalakan lagi.
  Cek juga syaratnya (punya bon hari itu, belum rekap, dst.) dan pengaturan notifikasi HP (mode hemat baterai,
  notifikasi Chrome diizinkan).
- **Status "Ditolak browser"**: izin notifikasi situs diblokir; ubah di pengaturan situs Chrome lalu muat ulang.
- **Jadwal tidak jalan**: `cron.job_run_details` & `net._http_response` (lihat `docs/notifikasi_penjadwal.sql`).
- **Sesi habis**: notifikasi yang diketuk membuka halaman login; setelah login motoris diarahkan ke halaman tujuan.

## 7. Foto outlet di Cloudflare R2 (modul 4.14, keputusan No. 36)

Foto outlet disimpan di bucket R2 **private**. Browser mengunggah langsung ke R2 lewat presigned URL
(PUT 5 menit) yang dibuat server; foto ditampilkan lewat presigned GET 10 menit. Kunci R2 hanya di server.

### 7a. Membuat bucket & kunci (sekali)
1. Cloudflare dashboard → **R2** → **Create bucket**, mis. `motoris-outlet` (lokasi otomatis). Jangan aktifkan
   akses publik (public bucket / r2.dev).
2. **R2 → Manage R2 API Tokens → Create API token**: izin **Object Read & Write**, batasi ke bucket di atas.
   Catat *Access Key ID* dan *Secret Access Key* (hanya ditampilkan sekali) serta *Account ID*.
3. Bucket → **Settings → CORS Policy → Add/Edit**, isi (ganti alamat Vercel):
```json
[
  {
    "AllowedOrigins": ["https://<aplikasi-anda>.vercel.app", "http://localhost:3000"],
    "AllowedMethods": ["PUT", "GET"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```
   Bila memakai domain sendiri, tambahkan juga ke `AllowedOrigins`. Uji dari HP lewat IP lokal
   (`http://192.168.x.x:3000`) perlu origin itu juga, tetapi kamera/lokasi hanya jalan di HTTPS atau localhost.

### 7b. Env (tanpa `NEXT_PUBLIC_`)
Isi di `.env.local` dan di Vercel → Settings → Environment Variables (**Production**), lalu redeploy:
```
R2_ACCOUNT_ID=<account id>
R2_ACCESS_KEY_ID=<access key id>
R2_SECRET_ACCESS_KEY=<secret access key>
R2_BUCKET=motoris-outlet
```
Bila env belum lengkap, halaman outlet tetap jalan dan kartu foto menampilkan "Penyimpanan foto belum diatur".

### 7c. Masalah umum
- **Unggah ditolak (HTTP 403)**: kunci salah/kedaluwarsa, token tidak punya izin tulis bucket itu, atau URL
  lewat 5 menit. **Galat CORS di konsol**: origin belum ada di CORS Policy (perhatikan http/https & port).
- **Foto tidak tampil**: URL lihat berumur 10 menit; muat ulang halaman.
- Foto lama dihapus otomatis setelah foto baru tersimpan; bila penghapusan gagal hanya dicatat di log server
  (`[r2] gagal menghapus objek`).
