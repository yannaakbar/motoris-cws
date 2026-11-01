// Keputusan migrasi yang dikonfirmasi pengguna 1 Nov 2026 (bukan data rahasia).

export const ALASAN = "Migrasi data v1.3";
export const ALASAN_OVERRIDE = "Migrasi v1.3 – rekap tidak tersedia";
export const ALASAN_OVERRIDE_STATUS = "Migrasi v1.3 – mengikuti realisasi sheet yang sudah dibayar";

/** B. Akun uji lama: semua barisnya dilewati dan dilaporkan sebagai ditolak. */
export const LEWATI_ID_KARYAWAN = new Set(["MTR011"]);

/** Status karyawan dari admin yang menimpa kolom Status Karyawan.csv (nonaktif = akun di-banned, tanpa password). */
export const STATUS_KARYAWAN: Record<string, "aktif" | "nonaktif"> = { MTR006: "nonaktif" };

/** A. Karyawan yang tidak ada di Karyawan.csv: profil nonaktif, email pengganti, akun Auth di-banned. */
export const DOMAIN_EMAIL_PENGGANTI = "migrasi.invalid";

/** Kolom produk PENJUALAN yang namanya tidak sama dengan kode Master_Produk. */
export const ALIAS_KOLOM_PRODUK: Record<string, string> = { KOPI: "KOP" };

/** C. Periode yang tidak ada di Periode_KPI.csv (HK target otomatis Senin–Jumat). */
export const PERIODE_TAMBAHAN = [
  { bulan: 12, tahun: 2025, tgl_mulai: "2025-12-01", tgl_selesai: "2025-12-26" },
  { bulan: 1, tahun: 2026, tgl_mulai: "2025-12-29", tgl_selesai: "2026-01-30" },
  { bulan: 2, tahun: 2026, tgl_mulai: "2026-02-02", tgl_selesai: "2026-02-27" },
];

/** Nama sheet (akhiran nama file CSV). Sheet Users sengaja tidak dibaca. */
export const SHEET = {
  karyawan: "Karyawan",
  produk: "Master_Produk",
  penjualan: "PENJUALAN",
  periode: "Periode_KPI",
  target: "Target_KPI",
  realisasi: "Realisasi_KPI",
  insentif: "Insentif",
  slip: "Slip_Gaji",
} as const;

export const BANK_VALID = new Set(["BCA", "BRI", "BNI", "MANDIRI", "BSI", "LAINNYA"]);

/** Panjang nomor rekening yang lazim (untuk peringatan angka 0 di depan hilang). */
export const PANJANG_REK: Record<string, number> = { BCA: 10, BRI: 15, MANDIRI: 13, BNI: 10, BSI: 10 };
