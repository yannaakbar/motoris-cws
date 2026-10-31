# Urutan Instruksi Claude Code — Aplikasi Motoris CWS

Simpan di `docs/urutan_instruksi_claude_code.md`. Kerjakan berurutan; satu langkah = satu sesi kerja.

**Kebiasaan setiap langkah**
- Ketik `/clear` sebelum memulai langkah baru agar konteks bersih (CLAUDE.md tetap terbaca otomatis).
- Untuk modul yang menyentuh uang (target, realisasi, insentif, slip), tekan **Shift+Tab** sampai mode **plan** aktif, minta rencana dulu, baca, baru setujui.
- Setelah setiap langkah selesai: uji manual di browser, lalu minta commit.
- Keputusan bisnis baru → bahas di chat Project claude.ai, lalu catat di `docs/keputusan_proyek.md`.
- Jangan pernah menempel isi `.env.local` (kunci Supabase) ke chat mana pun.

---

## Langkah 0 — Persiapan (manual, tanpa Claude Code)

1. Pasang **Node.js 22 LTS** atau lebih baru, dan **Git**.
2. Pasang Claude Code: `irm https://claude.ai/install.ps1 | iex` (Windows PowerShell) atau `curl -fsSL https://claude.ai/install.sh | bash` (macOS/Linux).
3. Susun folder:
   ```
   motoris-cws/
   ├── CLAUDE.md
   ├── docs/
   │   ├── PRD Aplikasi Motoris CWS web.pdf
   │   ├── Project Context.pdf
   │   ├── keputusan_proyek.md
   │   ├── urutan_instruksi_claude_code.md   ← file ini
   │   └── legacy/        ← admin.gs, user.gs, code.gs, auth.gs, pageadmin.html, pageuser.html, pagelogin.html
   ├── motoris-web/       ← dari motoris-modul-4.1.zip
   └── supabase/          ← dari motoris-modul-4.1.zip
   ```
4. Unduh template UI:
   ```bash
   cd motoris-cws
   git clone --depth 1 https://github.com/satnaing/shadcn-admin docs/referensi-ui/shadcn-admin
   ```
5. Jalankan `claude` di folder `motoris-cws`, login lewat browser.

---

## Langkah 1 — Setup proyek Next.js + modul 4.1

```
Ikuti motoris-web/README-SETUP.md: buat proyek Next.js di folder ini (root motoris-cws), install dependensi dan komponen shadcn, salin isi motoris-web/src ke src/, sesuaikan proxy.ts dengan versi Next.js yang terpasang, salin motoris-web/.env.example ke root. Kecualikan folder docs dari tsconfig dan ESLint. Pastikan npm run build lulus. Setelah itu hapus folder motoris-web. Jangan ubah folder supabase/ dan docs/ (kecuali menambah file).
```

**Manual setelahnya:** salin `.env.example` → `.env.local`, isi `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Jalankan `npm run dev`, lakukan 7 uji manual di README-SETUP (login admin, lockout, satu sesi, dll).

## Langkah 2 — Git

```
Inisialisasi git di folder ini. Pastikan .env*.local, node_modules, .next, dan docs/referensi-ui/shadcn-admin/.git tidak ikut ter-commit. Buat commit pertama "Setup Next.js + modul 4.1 login & sesi".
```

(Opsional) buat repo private di GitHub lalu minta Claude Code push ke sana — perlu untuk deploy Vercel nanti.

## Langkah 3 — Hubungkan Supabase CLI

**Manual dulu:** `npx supabase login` (buka browser). Siapkan Project ref (Settings → General) dan password database.

```
Hubungkan proyek ini ke Supabase dengan supabase link (saya akan mengetik password database sendiri saat diminta). Lalu tandai migration 0001–0012 sebagai sudah terpasang sesuai bagian Status di CLAUDE.md, dan pastikan npx supabase migration list menunjukkan lokal dan remote sama. Jangan jalankan db push.
```

## Langkah 4 — Tema & layout (keputusan No. 7 dan 8)

```
Kerjakan tema dan layout sesuai bagian "Desain UI" di CLAUDE.md dan keputusan No. 7 & 8. Tulis rencana dulu.

Tema (src/app/globals.css):
- Warna persis sesuai CLAUDE.md: putih/hitam dasar, kuning aksen, ring kuning.
- Tambahkan token warna status terpisah dari kuning: --success (hijau), --warning (oranye), --destructive (merah), --muted (abu) agar bisa dipakai badge achievement nanti.
- Tema terang saja untuk sekarang.

Layout admin (/admin):
- Meniru docs/referensi-ui/shadcn-admin: sidebar shadcn (npx shadcn add sidebar) yang bisa diciutkan di desktop dan jadi drawer di HP, latar hitam, item aktif kuning.
- Header: tombol buka/tutup sidebar, breadcrumb, menu pengguna (nama, peran, Ganti password, Keluar).
- Menu dikelompokkan:
  Utama: Dashboard
  Data Master: Karyawan, Produk Rokok, Produk Gonusa
  Operasional: Bon Stok, Rekap Harian
  KPI: Periode KPI, Target KPI, Realisasi KPI
  Keuangan: Insentif, Slip Gaji
  Lainnya: Laporan, Setting
- Halaman yang belum ada dibuat sebagai placeholder "Segera hadir" yang tetap dilindungi wajibPeran("admin").

Layout motoris (/motoris):
- Tanpa sidebar. Header ringkas (nama, menu Akun) + navigasi bawah tetap: Beranda (/motoris), Rekap (/motoris/rekap), Stok (/motoris/stok), KPI (/motoris/kpi), Akun (/motoris/akun).
- Target sentuh ≥ 44 px, label + ikon, item aktif jelas, memperhitungkan safe-area bawah HP. Konten tidak tertutup navigasi bawah.
- Halaman Akun berisi profil singkat, Ganti password, Keluar. Halaman lain placeholder.

Umum:
- Pakai ikon lucide-react (sudah ada), jangan tambah @tabler/icons, TanStack Router, atau Clerk dari template.
- Pertahankan logika sesi: PeringatanSesi tetap tampil paling atas di kedua layout, wajibPeran tetap dipanggil di layout dan setiap halaman.
- Rapikan halaman login dan ganti password dengan tema baru (logo/teks "Motoris CWS", aksen kuning).
- Jangan teks kuning di atas putih.
- Pastikan npm run lint dan npm run build lulus, lalu commit dan push.
```

**Uji:** buka di HP lewat jaringan yang sama (`npm run dev -- -H 0.0.0.0`, akses `http://IP-laptop:3000`) atau DevTools mode HP 360 px.

## Langkah 5 — Modul 4.5 Karyawan & akun

**Manual dulu:** tambahkan ke `.env.local` → `SUPABASE_SERVICE_ROLE_KEY=...` (Settings → API Keys → secret/service_role). Tanpa awalan `NEXT_PUBLIC_`.

```
Kerjakan modul 4.5 PRD (Karyawan dan akun). Tulis rencana dulu dan tunggu persetujuan saya.

Service role:
- Saya sudah menambahkan SUPABASE_SERVICE_ROLE_KEY di .env.local (jangan baca atau tampilkan isinya).
- Buat src/lib/supabase/admin.ts dengan `import "server-only"` (install paket server-only), validasi env dengan Zod di file server terpisah (bukan src/lib/env.ts yang dipakai client).
- Client service role hanya dipanggil dari Server Action yang lebih dulu memanggil wajibPeran("admin").

Halaman /admin/karyawan (gaya tabel data shadcn-admin):
- Tabel: ID karyawan, nama, jabatan, DSO, no HP, bank, status; pencarian nama/ID, filter status, paginasi.
- Field form mengikuti sheet Karyawan: id_karyawan (wajib, unik, input manual dengan saran nomor berikutnya), nama, email, dso (default "Kuningan"), jabatan (default "Motorist Office"), no_hp, tanggal_masuk, bank, no_rek.
- Bank berupa pilihan tetap (BCA, BRI, BNI, Mandiri, BSI, Lainnya) disimpan huruf besar, karena biaya transfer slip bergantung pada nilai persis "BCA".

Aksi (semua Server Action + Zod):
1. Tambah karyawan: cek id_karyawan & email belum dipakai → auth.admin.createUser (email_confirm true, password sementara acak 12 karakter, app_metadata {role:"motoris", nama, id_karyawan}) → trigger membuat profil → lengkapi kolom profil lainnya. Bila langkah profil gagal, hapus lagi user Auth-nya. Tampilkan password sementara SEKALI di dialog dengan tombol salin; jangan disimpan atau dicatat di log.
2. Edit: semua field; perubahan email juga diubah di Auth (email_confirm true). Nama di app_metadata ikut diperbarui.
3. Nonaktifkan: status nonaktif + ban user Auth + hapus baris sesi_aktif (motoris langsung keluar di klik berikutnya). Admin tidak bisa menonaktifkan dirinya sendiri.
4. Aktifkan kembali: status aktif + cabut ban.
5. Reset password: password sementara baru, wajib_ganti_password = true, hapus sesi_aktif, tampilkan sekali.
Tidak ada hapus permanen (data karyawan terhubung ke data uang).

Lainnya:
- Form hanya membuat role motoris; admin baru tetap lewat SQL.
- Pesan galat ramah dalam bahasa Indonesia (email sudah terdaftar, ID sudah dipakai, dll).
- Bila perlu perubahan skema, buat migration 0013 + uji di supabase/tests/uji_skema.sql, lalu db push.
- Setelah selesai: npm run lint, npm run build, lalu pastikan string service role tidak muncul di folder .next/static. Commit dan push.
```

## Langkah 6 — Modul 4.6 Produk (rokok + menu Gonusa terpisah)

```
Kerjakan modul 4.6 PRD dan keputusan No. 2 & 3 di docs/keputusan_proyek.md: halaman Produk Rokok (kode, nama, nama cetak, isi per bal, flat & jumlah flat per motoris, peran KPI GDP, urutan, aktif/nonaktif) dan halaman Produk Gonusa terpisah (nama, sub-kategori, satuan, harga; tambah/edit/hapus memakai fungsi public.hapus_produk). Ubah harga = baris baru di produk_harga dengan tanggal berlaku, tampilkan riwayat harga. Build, commit.
```

## Langkah 7 — Modul 4.8 Periode KPI & 4.9 Target KPI

```
Kerjakan modul 4.8 dan 4.9 PRD. Periode: tambah/edit/hapus, HK target otomatis Senin–Jumat dengan opsi manual, hanya satu periode aktif (aktifkan satu = nonaktifkan yang lain dalam satu transaksi). Target: tabel per periode untuk semua motoris aktif, tambah/edit, salin dari periode sebelumnya, import CSV dengan pratinjau dan validasi. Perubahan target wajib alasan (app.alasan → audit_log). Motoris bisa melihat targetnya sendiri. Rencana dulu, lalu kerjakan, build, commit.
```

## Langkah 8 — Modul 4.7 Bon stok

```
Kerjakan modul 4.7 PRD: generate bon awal global (pilih tanggal & produk, jumlah per motoris, centang penerima, total keluar), edit bon awal per karyawan, penambahan bon per karyawan dengan kolom Total, input Sisa Pembawaan, dan halaman Lihat Stok untuk motoris. Semua angka lewat stok_mutasi; untuk penulisan banyak baris pakai fungsi Postgres security definer dalam satu transaksi (migration baru 0013+). Cetak bon (4.7c) dikerjakan di langkah laporan. Rencana dulu, tambahkan uji di supabase/tests/uji_skema.sql, lalu db push, build, commit.
```

## Langkah 9 — Modul 4.4 Rekap harian + 4.10 Realisasi KPI

```
Kerjakan modul 4.4 dan 4.10 PRD dalam satu fungsi server: buat fungsi Postgres simpan_rekap_harian (security definer, satu transaksi) yang memvalidasi bilangan bulat ≥ 0 dan QTY ≤ sisa stok hari itu, menyimpan rekap + item (harga snapshot), mencatat mutasi terjual & N+, lalu menghitung ulang realisasi periode aktif motoris itu. Rumus realisasi sesuai Project Context (HK aktual = hari ada rekap; EC P1/P2/GDP, Omset, Call = rata-rata per HK aktual 2 desimal; Kopi = total QTY produk peran_kpi kopi; status LOLOS/GUGUR/target_tidak_ada dihitung di server), JANGAN memakai indeks kolom tetap (temuan #3). Lewati baris realisasi yang is_override. Sertakan contoh data uji dan hasil yang diharapkan. Lalu form rekap mobile untuk motoris (bisa edit di hari yang sama), halaman koreksi rekap untuk admin (alasan wajib, audit), halaman Realisasi KPI admin dengan tombol hitung ulang dan override beralasan. Rencana dulu dan tunggu persetujuan saya sebelum menulis rumus.
```

**Sebelum menyetujui rencana:** bawa ringkasan rumusnya ke chat Project untuk dicek.

## Langkah 10 — Dashboard 4.2 (motoris) & 4.3 (admin) dengan Realtime

```
Kerjakan modul 4.2 dan 4.3 PRD: kartu ringkasan, tabel realisasi vs target bulan lalu, achievement periode aktif per KPI (badge, persen, kekurangan, kebutuhan per hari, sisa HK sesuai rumus di Project Context), update otomatis lewat Supabase Realtime. Admin: tabel achievement semua motoris urut dari paling tertinggal, daftar motoris yang belum rekap hari ini, tren harian Call/EC/Omset, peringkat per KPI. Perhatikan perbedaan logika badge user vs admin di kode lama — samakan dan sebutkan pilihan Anda. Build, commit.
```

## Langkah 11 — Modul 4.11 Aturan insentif, parameter gaji, setting umum

```
Kerjakan modul 4.11 PRD: halaman Setting dengan tab Parameter Gaji (riwayat per tanggal berlaku, berlaku per awal bulan), Aturan Insentif (default dan per periode, nominal & KPI penentu), dan Setting Umum (nama PGL, produk N+, nama & jabatan pimpinan). Semua perubahan tercatat di audit_log. Build, commit.
```

## Langkah 12 — Modul 4.12 Insentif

```
Kerjakan modul 4.12 PRD: generate insentif per periode untuk semua atau satu motoris (yang sudah ada dilewati), generate ulang selama belum dibayar, tandai dibayar + tanggal. Hitung di fungsi Postgres memakai aturan_insentif yang berlaku (aturan periode menimpa default) dan keputusan No. 5 (status target_tidak_ada = semua 0, sama seperti GUGUR). Sertakan contoh data uji dan hasil yang diharapkan. Rencana dulu dan tunggu persetujuan saya.
```

## Langkah 13 — Modul 4.13 Slip gaji

```
Kerjakan modul 4.13 PRD: generate slip bulan N dengan insentif periode bulan N-1, komponen dari parameter_gaji yang berlaku, gaji pokok/bensin/makan = tarif harian × HK aktual, BPJS dibulatkan biasa (keputusan No. 4), biaya transfer jika bank bukan BCA, PPh 21 manual, HK bisa diubah admin. Status draft → final → dibayar; motoris hanya melihat slip dibayar. PDF A5 dengan header/footer CWS dan tanda tangan pimpinan, disimpan di bucket private slip-gaji, diunduh lewat signed URL berumur pendek. Sertakan contoh perhitungan satu slip lengkap. Rencana dulu dan tunggu persetujuan saya.
```

## Langkah 14 — Modul 4.16 Laporan & export (+ cetak bon 4.7c)

```
Kerjakan modul 4.16 PRD dan cetak bon 4.7c: laporan realisasi KPI per periode (cetak, PDF, Excel), export Excel Rekap Harian (satu sheet per tanggal, Sabtu-Minggu dilewati, kolom produk dinamis), rekap insentif & penggajian per bulan, Cetak Setoran Harian rokok & kopi (2 salinan berdampingan, rincian pecahan), Cetak Stok Rokok. Proses export dibuat efisien untuk batas fungsi Vercel Hobby. Build, commit.
```

## Langkah 15 — Deploy ke Vercel

**Manual dulu:** push repo ke GitHub (private), buat proyek di Vercel Hobby dari repo itu, isi Environment Variables (URL, publishable key, service role key).

```
Siapkan deploy ke Vercel: pastikan tidak ada fitur khusus Vercel, build produksi lulus, dan beri saya daftar pengaturan yang harus diubah di Supabase (Site URL, redirect URL) untuk alamat *.vercel.app saya. Tambahkan juga workflow GitHub Actions untuk backup harian pg_dump (PRD §6) yang menyimpan hasil sebagai artifact.
```

## Langkah 16 — Migrasi data dari Google Sheets (PRD §7)

```
Buat skrip migrasi data sesuai PRD §7 dan keputusan No. 6: baca CSV hasil ekspor tiap sheet dari folder data-migrasi/ (jangan di-commit), cocokkan nama karyawan ke id dan nama produk ke kode, pecah kolom produk PENJUALAN menjadi rekap_harian_item, import ke tabel staging, validasi, lalu pindah ke tabel final. Buat akun Auth per karyawan dengan password sementara. Hanya periode terbaru yang aktif. Hasilkan laporan selisih (baris gagal cocok, total per bulan) sebelum data final ditulis. Rencana dulu.
```

Lalu jalankan paralel 1 periode dan bandingkan realisasi, insentif, slip dengan sistem lama.

---

## Fase 2 (setelah Fase 1 berjalan)
- 4.14 Manajemen outlet + Cloudflare R2 (foto) + peta & clustering.
- 4.15 Cek outlet (daftar cek, rute, navigasi Google Maps).
- 4.17 Sesi aktif & audit log (admin paksa logout, lihat audit).
