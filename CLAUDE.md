# Aplikasi Motoris CWS Kuningan — Web

Migrasi Apps Script + Google Sheets v1.3 (PT Cipta Wahana Sentosa) ke Next.js + Supabase.
Dua role: **motoris** (salesman lapangan, pakai HP) dan **admin** (kantor, desktop; juga cek outlet via HP).

## Sumber kebenaran
- `docs/PRD Aplikasi Motoris CWS web.pdf` — kebutuhan per modul (4.1–4.17) dan data model (§5).
- `docs/Project Context.pdf` — aturan bisnis v1.3 (rumus realisasi, insentif, slip) dan daftar temuan bug.
- `docs/keputusan_proyek.md` — keputusan yang sudah dikonfirmasi admin. Ikuti ini bila berbeda dengan PRD/kode lama.
- `docs/legacy/*.gs, *.html` — kode Apps Script lama, acuan aturan bisnis.
- Bila permintaan bertentangan dengan PRD: sebutkan konfliknya dan tanyakan dulu.
- Bila menemukan bug di kode lama: jangan ditiru; tandai dan usulkan perbaikan.
- Jangan mengarang angka bisnis (nominal insentif, gaji, potongan, tarif). Ambil dari dokumen atau tanyakan.

## Stack
- Next.js App Router + TypeScript strict, Tailwind CSS, shadcn/ui, Zod.
- Supabase: Postgres, Auth (email + password), RLS, Realtime, Storage (PDF slip). Foto outlet di Cloudflare R2.
- Hosting gratis: Vercel Hobby + Supabase Free + R2. Jangan pakai layanan khusus Vercel (KV, Blob, Postgres, Edge Config, Cron). Kode harus portabel.
- Next.js 16+: middleware ada di `src/proxy.ts`.

## Konvensi
- Nama tabel/kolom snake_case bahasa Indonesia sesuai PRD. Teks UI bahasa Indonesia. Nama variabel/fungsi boleh bahasa Indonesia (gaya yang sudah ada).
- Uang = integer Rupiah (bigint). Tanggal = date/timestamptz, zona Asia/Jakarta (`public.hari_ini_jakarta()`). Periode = bulan 1–12 + tahun numerik.
- Relasi selalu lewat id (uuid/FK), tidak pernah lewat nama.
- Mobile-first: halaman motoris nyaman di layar 360 px.
- Logika hitung (realisasi, insentif, slip) hanya di server: Postgres function, Server Action, atau Route Handler. Tidak pernah di client.
- Validasi input dengan Zod di client dan server.

## Database
- Migration di `supabase/migrations/`, bernomor urut (`0013_...sql` berikutnya). Satu migration per perubahan skema; jangan ubah migration yang sudah dijalankan.
- File migration baru dibuat manual dengan nomor 4 digit berurutan (`0013_nama.sql`, `0014_nama.sql`, ...). JANGAN pakai `supabase migration new` (membuat nama timestamp).
- JANGAN pernah menjalankan `supabase db reset --linked` atau `supabase db pull` tanpa izin eksplisit pengguna.
- RLS wajib di setiap tabel baru. Helper: `public.is_admin()`, `public.is_pengguna_aktif()`. Motoris hanya data miliknya (`karyawan_id = auth.uid()`), admin semua.
- Penulisan motoris yang menyentuh stok/realisasi lewat fungsi `security definer` (satu transaksi), bukan insert langsung.
- Data bernilai uang tidak dihapus permanen: soft delete (`dihapus_pada`) + audit log. Alasan koreksi dikirim dengan `select set_config('app.alasan', '...', true)` di transaksi yang sama.
- Fungsi `security definer` selalu `set search_path = ''` dan nama objek lengkap (`public.x`).
- Uji SQL: `supabase/tests/uji_skema.sql` (hanya di DB lokal). Tambahkan uji untuk setiap fungsi/policy baru.

## Desain UI
- JANGAN meniru tampilan file HTML lama (`docs/legacy/pageadmin.html`, `pageuser.html`, `pagelogin.html`): warna, gradien gelap, sidebar, kartu, dan gaya tombolnya tidak dipakai.
- File HTML lama hanya acuan **alur, field, urutan input, dan teks/label** — bukan acuan visual.
- Desain baru: komponen shadcn/ui, bersih dan terang, mobile-first untuk motoris, tabel/desktop untuk admin.

### Template acuan: Shadcn Admin (satnaing) — MIT
- Sumber: https://github.com/satnaing/shadcn-admin (demo: https://shadcn.io/template/satnaing-shadcn-admin). Salinan referensi di `docs/referensi-ui/shadcn-admin/`.
- Ambil **tampilan dan pola komponennya**: sidebar admin, header, tabel data (filter, pencarian, paginasi, toolbar), form, kartu dashboard, command menu, halaman settings.
- JANGAN ambil struktur proyeknya: template memakai Vite + TanStack Router + Clerk. Proyek ini tetap Next.js App Router + Supabase Auth. Pindahkan komponen ke `src/components/`, ganti routing ke `next/link`/`next/navigation`.
- Folder `docs/` harus dikecualikan dari build: tambahkan `"docs"` ke `exclude` di `tsconfig.json` dan ke ignore ESLint.
- Pertahankan atribusi MIT: simpan file LICENSE template di `docs/referensi-ui/` dan sebut di README.
- Layout admin: sidebar (otomatis jadi sheet/drawer di HP) seperti template.
- Layout motoris: JANGAN pakai sidebar. Pakai header ringkas + navigasi bawah (bottom nav) 4–5 menu, target sentuh ≥ 44 px, nyaman di layar 360 px.
- Tema default terang. Mode gelap boleh disediakan nanti, bukan prioritas.

### Warna: hitam, putih, kuning sebagai aksen
Atur lewat CSS variables tema shadcn di `src/app/globals.css` (Tailwind v4, oklch):
- `--background`: putih `oklch(1 0 0)`; `--foreground`: hitam `oklch(0.141 0.005 285.823)` (zinc-950).
- `--primary`: hitam (zinc-950); `--primary-foreground`: putih → tombol utama hitam teks putih.
- `--accent` / aksen merek: kuning `oklch(0.852 0.199 91.936)` (yellow-400); `--accent-foreground`: hitam.
- `--ring`: kuning (fokus input terlihat jelas).
- Sidebar admin: latar hitam, teks putih, item aktif ditandai kuning.
- Kuning hanya untuk aksen: item menu aktif, badge, highlight angka penting, garis/indikator, fokus. Jangan untuk blok teks panjang.
- **Kontras:** jangan pernah teks kuning di atas putih (tidak terbaca, apalagi di bawah matahari). Kuning selalu sebagai latar dengan teks hitam, atau di atas latar hitam.
- Warna status tetap terpisah dari kuning merek: hijau = tercapai/LOLOS, merah = GUGUR/galat, oranye = hampir/peringatan, abu = tanpa target. Badge achievement memakai warna status ini, bukan kuning.

## Keamanan
- Jangan simpan password; pakai Supabase Auth.
- Service role key hanya di server (env tanpa `NEXT_PUBLIC_`), tidak pernah di kode client.
- Hak akses dicek di RLS dan di server (layout/action memanggil `wajibPeran()`), bukan hanya di UI.
- PDF slip di bucket private `slip-gaji`, dibagikan lewat signed URL berumur pendek.
- Role user hanya dari `raw_app_meta_data` (diisi server), tidak pernah dari `user_metadata`.

## Struktur
- `src/lib/supabase/{client,server,proxy}.ts` — client Supabase.
- `src/lib/auth/` — konstanta, `ambilSesi`/`wajibLogin`/`wajibPeran`, action keluar & perpanjang sesi.
- `src/lib/validasi/` — skema Zod.
- `src/app/admin/*`, `src/app/motoris/*` — halaman per role.

## Perintah
- `npm run dev` — jalankan lokal (http://localhost:3000).
- `npm run build` — wajib lulus sebelum menyatakan pekerjaan selesai.
- `npx supabase db push` — kirim migration baru ke project Supabase (setelah `supabase link`).

## Cara kerja
- Sebelum menulis kode: sebutkan modul PRD yang dikerjakan dan file yang dibuat/diubah.
- Untuk logika hitung: sertakan contoh data uji dan hasil yang diharapkan.
- Tanyakan dulu bila ambigu dan salah tebak mahal (skema, rumus uang, hak akses). Hal kecil: pilih default wajar dan sebutkan.
- Jawab dalam bahasa Indonesia, ringkas.

## Status
- Database Supabase: migration 0001–0012 sudah dijalankan manual lewat SQL Editor dan sudah ditandai `applied` di remote (`supabase link` + `migration repair` selesai; `migration list` lokal = remote). Admin pertama sudah dibuat.
- 0013 (email profil unik, nilai bank tetap) sudah dikirim dengan `npx supabase db push --linked`.
- 0014 (`tambah_produk`, `koreksi_harga_produk`, harga > 0, peran KPI per kategori) sudah ditulis + uji di `uji_skema.sql` bagian 13, sudah di-push.
- 0015 (periode default nonaktif, `aktifkan_periode`, `v_periode_kpi`, semua target bulat, `simpan_target_massal`, `hapus_target`) + uji bagian 14, sudah di-push.
- 0016 (bon stok: `v_stok_harian` + kolom `nplus` terpisah, `cek_hari_kerja`, `kunci_stok`, `generate_bon_awal`, `simpan_bon_karyawan`, `hapus_penambahan`, `simpan_sisa_pembawaan`, audit stok) + uji bagian 15, sudah di-push.
- 0017 (rekap & realisasi: `realisasi_kpi` integer, `produk.prioritas`, soft delete rekap, `_simpan_rekap` internal + wrapper `simpan_rekap_harian`/`koreksi_rekap`/`hapus_rekap`, `_hitung_realisasi`/`hitung_ulang_realisasi`, `override_realisasi`/`batalkan_override`, trigger hitung ulang saat target/tanggal periode berubah, kunci periode ditutup) + uji bagian 16, sudah di-push.
- 0018 (achievement & dashboard: kolom `total_call/total_ec_p1/total_ec_p2/total_ec_gdp/total_omset` di `realisasi_kpi` — override: nilai × HK aktual, backfill periode tidak ditutup; `achievement_periode` (badge, persen floor, kekurangan, kebutuhan per hari dari total, sisa HK, badge keseluruhan, urut paling tertinggal); `tren_harian_periode` admin) + uji bagian 17, sudah di-push. 
- 0019 (setting 4.11: komentar `parameter_gaji.berlaku_mulai` (keputusan No. 16), trigger `parameter_gaji_jaga` (dipakai slip terkunci, tidak berlaku mundur — No. 27), `v_parameter_gaji`, `_komponen_slip` internal (dipakai lagi di 4.13), `pratinjau_slip`/`pratinjau_slip_nilai`, `simpan_aturan_insentif` (7 KPI, default membekukan aturan lama periode ditutup — No. 28)/`hapus_aturan_insentif_periode`, kunci periode ditutup di `aturan_insentif`, N+ harus produk aktif) + uji bagian 18, sudah di-push.
- 0020 (insentif 4.12: `_komponen_insentif` internal, `generate_insentif` (buat / timpa yang belum dibayar; sudah dibayar & dipakai slip final/dibayar dilewati; peringatan periode belum selesai), `tandai_insentif_dibayar` (banyak sekaligus; tolak kedaluwarsa & periode belum selesai), `batal_dibayar`/`hapus_insentif` (alasan wajib, soft delete), `insentif_kedaluwarsa` + `v_insentif`) + uji bagian 19, sudah di-push.
- 0021 (slip gaji 4.13: `periode_gaji` (default 16 bulan lalu–15, bayar tgl 30/Feb 28, HK Senin–Jumat; `info_periode_gaji`, `simpan_periode_gaji` menghitung ulang slip draft, HK manual dipertahankan), `slip_gaji.periode_gaji_id/nomor/hk_target_manual/hk_aktual_manual` (trigger `_isi_slip_gaji` mengisi periode & nomor), `insentif.dibayar_lewat_slip_id`, `_hitung_slip` internal (reuse `_komponen_slip`; insentif N-1 = 0 bila dibayar terpisah), `generate_slip`, `ubah_slip_draft`, `finalkan_slip`, `batal_final`, `tandai_slip_dibayar`/`batal_slip_dibayar`, `hapus_slip`, `simpan_pdf_slip`, `v_slip_gaji` + `_peringatan_slip`, menu Insentif menolak tandai dibayar insentif yang dipakai slip final/dibayar, bucket private `aset-slip` + path gambar di `setting_umum`) + uji bagian 20, sudah di-push.
- 0022 (laporan 4.16 & cetak stok 4.7c, keputusan No. 20 & 25: `kunci_rekap` (PK tanggal, audit record_id = tanggal), `cetak_setoran` (riwayat insert-only, snapshot angka + `baris` + `nama_pgl`, urut identity), `pratinjau_setoran`/`catat_cetak_setoran` (rokok mengunci tanggal; kopi tidak; pecahan hanya 100.000/50.000 kelipatan nominal), `ambil_cetak_setoran`/`info_setoran` (penanda `berubah` = snapshot ≠ rekap sekarang), `buka_kunci_rekap`, `status_kunci_rekap`, `simpan_rekap_harian` menolak tanggal terkunci (advisory lock shared vs eksklusif saat cetak rokok), `data_cetak_stok`, `data_rekap_harian`) + uji bagian 21, sudah di-push.
- 0023 (migrasi data v1.3: `insentif.sumber`/`slip_gaji.sumber` ('sistem'|'migrasi'), trigger `_jaga_arsip_insentif`/`_jaga_arsip_slip` (arsip hanya-baca; insentif arsip BELUM hanya dibayar/dibatalkan lewat slip sistem), pintas `app.migrasi` = 'impor'|'hapus' hanya dari koneksi DB langsung (session_user ≠ authenticator), `insentif_kedaluwarsa`/`generate_insentif`/`_peringatan_slip` melewati arsip, `migrasi_baris`, view `v_insentif`/`v_slip_gaji` + `sumber`) + uji bagian 22, sudah di-push.
- 0024 (flat total gudang, keputusan No. 32: `produk.flat_total_gudang` (hanya produk flat), `bon_stok_harian.flat_total` (null = aturan lama), `generate_bon_awal` kunci opsional `flat_total` (tidak dikirim: baris baru pakai bawaan, baris lama tetap; qty 0 + flat total tanpa baris bon_awal), `ubah_flat_total`, `data_cetak_stok` Stok Awal = greatest(flat_total, Σ bon awal + Σ penambahan), `tambah_produk` + `p_flat_total_gudang`) + uji bagian 23, sudah di-push dan lolos uji SQL; branch `fitur/flat-total-gudang` sudah di-merge ke `main` (3 Nov 2026).
- 0025 (rumus Cetak Stok, keputusan No. 33: `data_cetak_stok` Stok Awal flat = `flat_total`, Sisa = Σ semua mutasi, Penjualan = Stok Awal − Sisa − Sisa Pembawaan; field baru `penjualan_rekap`, `selisih_penjualan`, `peringatan`; `sisa_di_pgl` & `lebih_flat_total` dihapus) + uji bagian 24, lolos uji SQL, sudah di-push; branch `fitur/rumus-cetak-stok` sudah di-merge ke `main` (3 Nov 2026).
- 0026 (`set_penambahan`, keputusan No. 34: nilai absolut penambahan motoris × produk × tanggal, 0 = hapus, baris lama digabung, audit lewat UPDATE/DELETE, pesan penolakan menyebut penambahan minimal = terjual + N+ − bon awal − koreksi) + uji bagian 25, lolos uji SQL, sudah di-push; branch `fitur/alur-bon-harian` sudah di-merge ke `main` (3 Nov 2026).
- 0027 (keputusan No. 35: `achievement_periode` periode aktif memakai hari berjalan — hari kerja s/d kemarin yang punya bon atau rekap motoris mana pun, + hari ini bila motoris sudah rekap; kolom baru `realisasi_resmi`, `hari_berjalan`; periode tidak aktif tetap angka resmi; `data_cetak_stok` Sisa hanya dari motoris yang sudah rekap, field baru `rekap_motoris`) + uji bagian 26–27, lolos uji SQL, sudah di-push; branch `fitur/achievement-dan-cetak-stok` sudah di-merge ke `main` (5 Nov 2026). Kode UI butuh 0027; UI belum diuji manual terhadap Supabase. Migration berikutnya: 0028.
- Modul 4.2/4.3 dashboard: `/motoris` (kartu ringkas, achievement per KPI, tabel periode lalu) dan `/admin` (kartu, tabel achievement TanStack bisa dibuka per baris, belum rekap hari ini, tren harian 3 grafik kecil recharts — tanpa sumbu ganda, peringkat per KPI). Realtime lewat `src/hooks/use-segarkan-realtime.ts` (satu channel per halaman, debounce 1 s → `router.refresh()`). Komponen di `src/components/{dashboard,motoris/dashboard,admin/dashboard}/`, tipe di `src/lib/achievement.ts`. Badge keseluruhan tingkat over/tercapai ditulis `tercapai`. Butuh 0018. Build lulus; belum diuji manual terhadap Supabase.
- Flat total gudang (No. 32): isian bawaan di form produk rokok, kolom Flat total di generate bon, tab Flat total di `/admin/bon-stok` (`tabel-flat-total.tsx`, simpan per baris), tampilan bantu di tab Cetak stok (diganti No. 33: keluar ke motoris, penjualan rekap, selisih, peringatan; pengingat flat total bawaan di Produk Rokok). Lembar cetak tetap 6 kolom. Butuh 0024 & 0025. Build lulus; UI belum diuji manual (admin akan mengisi bawaan ARMOR 500 & KEMBANG TEBU 100 lalu mencoba generate bon).
- Alur bon harian (keputusan No. 34): tab Setting jatah (`tabel-setting-jatah.tsx`), Generate 1 klik + dialog konfirmasi (`form-generate.tsx`), tab Penambahan (`tabel-penambahan.tsx`, tampilan desktop & HP), input simpan otomatis bersama `sel-angka-otomatis.tsx` (aksi per sel tanpa `revalidatePath` agar fokus tidak hilang), tab Per karyawan tanpa input Tambah (koreksi bon awal, posisi stok, riwayat, hapus). Butuh 0026 untuk tab Penambahan. Lint & build lulus; contoh Rincian lulus terhadap SQL di PGlite; perilaku sel & dialog diuji di browser dengan aksi tiruan; belum diuji manual terhadap Supabase.
- Tab Rincian `/admin/bon-stok?tab=rincian` (hanya layar, keputusan No. 34): Flat gudang (pembanding, tanpa fallback), Bon awal, Penambahan, Total bon (= bon awal + penambahan), Sisa Pembawaan, Minta ke gudang (= Total bon − (Flat gudang − Sisa Pembawaan) bila positif, maksimal Total bon; produk non-flat dihitung dengan Flat gudang 0 = seluruh Total bon, kolom Flat gudang tetap "-"; produk flat tanpa flat total "-" dengan badge; badge merah bila Sisa Pembawaan > Flat gudang), Bal/Slop/Bks; loader server `src/lib/bon-stok/rincian.ts` (`data_cetak_stok` + `_pecah_bks`). Jumlah bal rokok = Σ bal per produk (isi per bal bisa berbeda), sisa gabungan dipecah ke slop/bks. Lembar Cetak Stok: judul SUB DSO KUNINGAN, bagian PENAMBAHAN NON FLAT, teks 14 px & angka 16 px; muat 1 halaman A4 sampai ±19 baris rokok + 2 Gonusa + 5 penambahan. Build lulus; belum diuji manual terhadap Supabase.
- Cetak Rincian `/cetak/rincian?tanggal=` (tombol Cetak di tab Rincian, tanpa migration): lembar `src/components/cetak/lembar-rincian.tsx`, A4 potret, No/Brand (nama cetak)/Bal/Slop/Bks + Jumlah, hanya rokok Total bon > 0, angka dari `muatRincianBon`. Tampilan diuji di browser dengan data contoh (22 brand muat 1 halaman); belum diuji terhadap data Supabase.
- Modul 4.7 a/b/d: `/admin/bon-stok` (tab Bon awal, Per karyawan, Sisa pembawaan; ringkasan sudah/belum bon) dan `/motoris/stok`. Komponen di `src/components/admin/bon-stok/`, validasi `src/lib/validasi/bon-stok.ts`. Butuh 0016. Build lulus; belum diuji manual terhadap Supabase. Cetak bon (4.7c) belum. Penambahan boleh di luar bon awal (keputusan No. 20): tidak membuat baris `bon_awal`; "punya bon awal" = ada baris `stok_mutasi` jenis `bon_awal`.
- Modul 4.4/4.10: `/motoris/rekap` (form bersama `src/components/rekap/form-rekap.tsx`, draft localStorage saat offline), `/admin/rekap-harian` (koreksi, tambah terlewat, hapus — alasan wajib), `/admin/realisasi-kpi` (hitung ulang, override), realisasi di `/motoris/kpi`, prioritas P1/P2 di produk rokok. Loader form `src/lib/rekap/muat-form.ts`. Butuh 0017. Build lulus; belum diuji manual terhadap Supabase. Hasil kirim motoris tampil di dialog (`src/components/rekap/dialog-hasil-rekap.tsx`, prop `dialogHasil`; ringkasan dibaca server dari `v_rekap_harian_total`, batas tunggu 30 detik, key form per tanggal agar dialog tidak hilang saat remount); form admin tetap toast. Fungsi `_…` internal (tidak di-grant ke authenticated); stok rekap dikunci `kunci_stok` urut produk_id.
- Modul 4.8/4.9: `/admin/periode-kpi`, `/admin/target-kpi` (edit tabel, salin, import CSV via id_karyawan), `/motoris/kpi` (target periode aktif). Komponen di `src/components/admin/{periode,target}/`. Butuh 0015. Build lulus; belum diuji manual terhadap Supabase.
- Periode `ditutup` dikunci di level tabel (0017, trigger `tolak_periode_ditutup`): rekap, item, stok_mutasi, bon_stok_harian, target, realisasi; hitung ulang juga ditolak. Membuka kembali periode tetap boleh.
- Modul 4.6 produk: `/admin/produk-rokok` dan `/admin/produk-gonusa` (komponen di `src/components/admin/produk/`, Server Action bersama di `src/app/admin/_produk/actions.ts`). Tambah produk & koreksi harga butuh 0014. Build lulus; belum diuji manual terhadap Supabase.
- Modul 4.5 karyawan & akun: `/admin/karyawan` + Server Action di `src/app/admin/karyawan/actions.ts`; service role di `src/lib/supabase/admin.ts` (server-only, hanya untuk `auth.admin.*`; tulis tabel tetap via sesi admin agar audit mencatat pelaku). Build lulus; belum diuji manual terhadap Supabase.
- Kode modul 4.1 login & sesi: sudah dipasang di `src/` (Next.js 16.4, shadcn base Radix), `npm run build` lulus; belum diuji manual terhadap Supabase. `cacheComponents` sengaja tidak dinyalakan (semua halaman dinamis karena cookie sesi).
- Tema & layout (keputusan No. 7 & 8): tema hitam/putih/kuning + token status (`success`, `warning`, `destructive`, `muted`) di `globals.css`; layout admin = sidebar shadcn (`src/components/admin/`, menu di `menu-admin.ts`), layout motoris = header + navigasi bawah (`src/components/motoris/`). Halaman menu yang belum dibuat memakai `<SegeraHadir>`.
- Modul 4.11 setting: `/admin/setting` (tab Parameter gaji, Aturan insentif, Umum; `?tab=`), komponen `src/components/admin/setting/`, validasi `src/lib/validasi/setting.ts`, Server Action `src/app/admin/setting/actions.ts`. Pratinjau slip dihitung server. Setelah KPI penentu berubah muncul ajakan hitung ulang (tidak otomatis, No. 24e). Butuh 0019. Build lulus; belum diuji manual terhadap Supabase.
- Uji SQL: `uji_skema.sql` bagian 1–25 lulus untuk 0001–0026 di PGlite 0.3.15 (Postgres 17). PGlite terbaru (Postgres 18) gagal di uji `hapus_produk`: pelanggaran FK RESTRICT memakai kode error lain sehingga `exception when foreign_key_violation` tidak menangkapnya; perlu diperbaiki sebelum Supabase naik ke Postgres 18.
- Modul 4.12 insentif: `/admin/insentif` (pilih periode, ringkasan, generate semua/satu, generate ulang, tandai dibayar, batal dibayar, hapus), komponen `src/components/admin/insentif/`, validasi `src/lib/validasi/insentif.ts`, Server Action `src/app/admin/insentif/actions.ts`; riwayat insentif di `/motoris/kpi` (`src/components/motoris/riwayat-insentif.tsx`, loader `src/lib/dashboard/insentif.ts`, juga dipakai kartu "Insentif terakhir"). Kedaluwarsa = belum dibayar dan hasil generate sekarang berbeda (realisasi hilang, status, atau komponen berubah) — bukan dari `dihitung_pada`. Butuh 0020. Build lulus; belum diuji manual terhadap Supabase.
- Modul 4.13 slip gaji: `/admin/slip-gaji` (kartu periode gaji, generate, tabel + finalkan/tandai dibayar banyak sekaligus, ubah draft, batal final/dibayar, hapus, pratinjau PDF di Route Handler `/admin/slip-gaji/pratinjau/[id]`, unduh/buat ulang PDF), tab Setting "Aset slip" (unggah header/footer/ttd, Server Action body limit 2 MB di `next.config.ts`), bagian "Slip gaji" di `/motoris/akun`. PDF A5 dibuat server dengan `@react-pdf/renderer` (`src/lib/slip/`), disimpan di `slip-gaji/<karyawan_id>/<slip_id>.pdf` saat ditandai dibayar; unduh via signed URL 60 detik. Komponen `src/components/admin/slip/`, `src/components/slip/rincian-slip.tsx`, validasi `src/lib/validasi/slip.ts`. Dashboard 4.2/4.3 sudah membaca `slip_gaji` (No. 26). Butuh 0021. Build lulus; belum diuji manual terhadap Supabase.
- Uji render PDF lokal: `tsx` gagal memuat `@react-pdf` (paket ESM-only); bundel dulu dengan esbuild (`--format=esm --packages=external`) lalu jalankan dengan node.
- Modul 4.16 laporan & 4.7c cetak stok: `/admin/laporan` (tab Setoran harian, Cetak stok, Realisasi KPI, Rekap harian, Insentif & gaji; `?tab=`), komponen `src/components/admin/laporan/`, Server Action `src/app/admin/laporan/actions.ts`, validasi/tipe `src/lib/validasi/laporan.ts`, loader `src/lib/laporan/data.ts`. Halaman cetak tanpa sidebar di `src/app/cetak/*` (layout `wajibPeran('admin')`, proxy: `/cetak` admin saja): setoran A4 landscape 2 salinan (`/cetak/setoran/[id]` = cetakan dari riwayat, "Lihat cetakan lama" tidak mengunci), stok, realisasi. Excel (exceljs) & PDF realisasi di Route Handler `src/app/admin/laporan/{excel,pdf}/*` (runtime nodejs, no-store). Insentif & gaji bulan X dipisah: insentif periode KPI X (dibayar di slip X+1) dan slip gaji X (insentif X−1). Form rekap motoris menampilkan pesan kunci + tombol nonaktif. Cetak bon awal per motoris tidak dibuat (tidak ada di PRD). Butuh 0022. Build lulus; belum diuji manual terhadap Supabase.
- Langkah 16 migrasi data (PRD §7): skrip `scripts/migrasi/` (`npm run migrasi -- --uji | --tulis [--timpa]`, Node 24 menjalankan TS langsung, `pg` + `csv-parse`), CSV & laporan & `password_sementara*.csv` di `data-migrasi/` (di-.gitignore, jangan di-commit). Keputusan pengguna 1 Nov 2026 di `scripts/migrasi/config.ts` (MTR011 dilewati; MTR008/MTR010 profil nonaktif + email `@migrasi.invalid` + akun banned; periode Des 2025–Feb 2026 tambahan; insentif Oktober 2026 tidak diimpor; insentif September 2026 arsip BELUM, dibayar lewat slip Oktober sistem baru; override realisasi untuk pasangan periode–motoris tanpa rekap). Skrip berjalan sebagai admin pertama (`request.jwt.claim.sub`) agar fungsi admin & audit_log jalan. Bersihkan hasil: `scripts/migrasi/hapus_migrasi.sql`. **SELESAI:** `--uji` lalu `--tulis` ke Supabase sudah dijalankan 1 Nov 2026 (10 profil, 11 periode, 1.108 rekap, 95 target, 98 realisasi, 91 insentif arsip, 83 slip arsip; keputusan No. 29–30). **Jangan jalankan `--tulis` lagi.** Butuh 0023.
- Langkah 15 deploy (kode): security headers + `poweredByHeader: false` di `next.config.ts`; PWA = `src/app/manifest.ts`, ikon `public/icons/` (sumber `scripts/ikon/ikon.svg`, `node scripts/ikon/buat-ikon.mjs`), `public/sw.js` HANYA cache `/_next/static/*` & `/icons/*` (didaftarkan `src/components/daftar-service-worker.tsx`, produksi saja; `sw.js` dikecualikan dari proxy). Backup harian `.github/workflows/backup-harian.yml` (02:00 WIB, pg_dump 17 schema public + data public/auth, gpg AES256, artifact 30 hari; secret `SUPABASE_DB_URL` session pooler & `BACKUP_PASSPHRASE`). Panduan: `docs/operasional.md`. Permissions-Policy mematikan kamera/lokasi — Fase 2 (4.14/4.15) harus membukanya `(self)`. Belum diuji: pemasangan PWA di Chrome Android, workflow backup di GitHub.
- Berikutnya (urut): (1) deploy Vercel + pengaturan Supabase Auth URL + uji PWA di Chrome Android; (2) isi secret backup GitHub & jalankan workflow manual sekali (tutorial ada di Project claude.ai); (3) Langkah 15b notifikasi Web Push sesuai keputusan No. 31; (4) operasional November: tutup periode Oktober, generate insentif Oktober, slip Oktober (dicek bersama sebelum final).
- Keputusan sesi 28 Okt 2026: salin target → HK = HK target periode tujuan; periode ditutup boleh dibuka admin; SEMUA target KPI bilangan bulat termasuk Call (EC P1/P2/GDP, Omset, Call, Kopi, HK). `realisasi_kpi` integer sejak 0017 (keputusan No. 18).
