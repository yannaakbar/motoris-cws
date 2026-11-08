import { z } from "zod";

// ---------- Paksa logout ----------
export const skemaAlasanSesi = z
  .string({ message: "Alasan wajib diisi" })
  .trim()
  .min(3, { message: "Alasan wajib diisi (min. 3 karakter)" })
  .max(200, { message: "Alasan maksimal 200 karakter" });

export const skemaPaksaLogout = z.object({
  user_id: z.string().uuid({ message: "Pengguna tidak valid" }),
  alasan: skemaAlasanSesi,
});

export const skemaPaksaLogoutSemua = z.object({
  alasan: skemaAlasanSesi,
  termasuk_admin: z.boolean(),
});

// ---------- Filter audit (dari URL) ----------
export const PER_HALAMAN_AUDIT = 50;

const tanggal = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)))
  .optional()
  .catch(undefined);

export const skemaFilterAudit = z
  .object({
    tabel: z.string().regex(/^[a-z_]{1,64}$/).optional().catch(undefined),
    oleh: z.string().uuid().optional().catch(undefined),
    dari: tanggal,
    sampai: tanggal,
    cari: z.string().trim().max(100).optional().catch(undefined),
    hal: z.coerce.number().int().min(1).max(100000).optional().catch(undefined),
  })
  // Rentang terbalik: tukar agar tidak ditolak database.
  .transform((f) => (f.dari && f.sampai && f.dari > f.sampai ? { ...f, dari: f.sampai, sampai: f.dari } : f));
export type FilterAudit = z.infer<typeof skemaFilterAudit>;

export const skemaIdAudit = z.coerce.number().int().positive();

// ---------- Tipe data dari fungsi 0031 ----------
export type BarisSesi = {
  user_id: string;
  nama: string;
  id_karyawan: string | null;
  role: "admin" | "motoris";
  dibuat_pada: string;
  terakhir_aktif: string;
  kedaluwarsa_pada: string;
  user_agent: string | null;
  ip: string | null;
  sesi_saya: boolean;
};

export type AksiAudit = "INSERT" | "UPDATE" | "DELETE";

export type BarisAudit = {
  id: number;
  waktu: string;
  tabel: string;
  aksi: AksiAudit;
  record_id: string | null;
  alasan: string | null;
  oleh: string | null;
  nama_pengubah: string | null;
  label: string | null;
  jumlah_kolom_berubah: number | null;
};

export type HalamanAudit = {
  total: number;
  baris: BarisAudit[];
  pengubah: { id: string; nama: string }[];
};

export type NilaiJson = string | number | boolean | null | NilaiJson[] | { [k: string]: NilaiJson };

export type DetailAudit = Omit<BarisAudit, "jumlah_kolom_berubah"> & {
  data_lama: Record<string, NilaiJson> | null;
  data_baru: Record<string, NilaiJson> | null;
  perubahan: { kolom: string; lama: NilaiJson; baru: NilaiJson }[];
  nama_ref: Record<string, string>;
};
