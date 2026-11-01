# Aplikasi Motoris CWS Kuningan — Web

Next.js (App Router) + Supabase untuk PT Cipta Wahana Sentosa. Panduan kerja dan aturan proyek: [CLAUDE.md](CLAUDE.md).

## Menjalankan lokal

1. `npm install`
2. Salin `.env.example` menjadi `.env.local`, isi `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   (Supabase → Project Settings → API). Jangan isi service_role / secret key di file ini.
3. `npm run dev` → http://localhost:3000 (otomatis ke `/login`).

`npm run build` juga membutuhkan kedua variabel di atas.

## Pengaturan Supabase Auth

- Email provider: minimum password length = 8; pendaftaran publik (sign up) mati.
- URL Configuration → Site URL: `http://localhost:3000` (nanti alamat Vercel).

## Deploy & operasional

Deploy Vercel, pengaturan Auth produksi, PWA, backup harian terenkripsi (GitHub Actions) dan pemulihannya,
reset password, serta rutinitas admin: [docs/operasional.md](docs/operasional.md).

## Atribusi

Tampilan dan pola komponen UI mengacu pada [Shadcn Admin](https://github.com/satnaing/shadcn-admin) oleh satnaing,
lisensi MIT — lihat [LICENSE-shadcn-admin](LICENSE-shadcn-admin).
