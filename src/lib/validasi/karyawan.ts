import { z } from "zod";

// Disimpan huruf besar persis seperti ini: biaya transfer slip = 0 hanya bila bank = "BCA".
export const DAFTAR_BANK = ["BCA", "BRI", "BNI", "MANDIRI", "BSI", "LAINNYA"] as const;
export type Bank = (typeof DAFTAR_BANK)[number];

export const LABEL_BANK: Record<Bank, string> = {
  BCA: "BCA",
  BRI: "BRI",
  BNI: "BNI",
  MANDIRI: "Mandiri",
  BSI: "BSI",
  LAINNYA: "Lainnya",
};

export const DSO_BAWAAN = "Kuningan";
export const JABATAN_BAWAAN = "Motorist Office";

// Field kosong dari FormData ("") → null.
const teksOpsional = (maks: number, pesan: string) =>
  z
    .string()
    .trim()
    .max(maks, { message: pesan })
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

export const skemaKaryawan = z.object({
  id_karyawan: z
    .string({ message: "ID karyawan wajib diisi" })
    .trim()
    .toUpperCase()
    .min(1, { message: "ID karyawan wajib diisi" })
    .max(20, { message: "ID karyawan maksimal 20 karakter" })
    .regex(/^[A-Z0-9_-]+$/, { message: "ID karyawan hanya huruf, angka, - atau _" }),
  nama: z
    .string({ message: "Nama wajib diisi" })
    .trim()
    .min(1, { message: "Nama wajib diisi" })
    .max(100, { message: "Nama maksimal 100 karakter" }),
  email: z
    .string({ message: "Email wajib diisi" })
    .trim()
    .toLowerCase()
    .min(1, { message: "Email wajib diisi" })
    .max(254, { message: "Email terlalu panjang" })
    .email({ message: "Format email tidak valid" }),
  dso: teksOpsional(50, "DSO maksimal 50 karakter"),
  jabatan: teksOpsional(50, "Jabatan maksimal 50 karakter"),
  no_hp: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, ""))
    .refine((v) => v === "" || /^\+?\d{8,15}$/.test(v), { message: "No HP 8–15 digit angka" })
    .transform((v) => (v === "" ? null : v))
    .optional()
    .transform((v) => v ?? null),
  tanggal_masuk: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), { message: "Tanggal masuk tidak valid" })
    .transform((v) => (v === "" ? null : v))
    .optional()
    .transform((v) => v ?? null),
  bank: z
    .union([z.enum(DAFTAR_BANK, { message: "Pilih bank dari daftar" }), z.literal("")])
    .optional()
    .transform((v) => (v ? v : null)),
  no_rek: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, ""))
    .refine((v) => v === "" || /^\d{5,20}$/.test(v), { message: "No rekening 5–20 digit angka" })
    .transform((v) => (v === "" ? null : v))
    .optional()
    .transform((v) => v ?? null),
});

export type InputKaryawan = z.input<typeof skemaKaryawan>;
export type DataKaryawan = z.output<typeof skemaKaryawan>;

export const skemaIdProfil = z.string().uuid({ message: "Karyawan tidak valid" });

// Baris tabel /admin/karyawan (kolom dari public.profiles).
export type BarisKaryawan = {
  id: string;
  id_karyawan: string;
  nama: string;
  email: string | null;
  dso: string | null;
  jabatan: string | null;
  no_hp: string | null;
  tanggal_masuk: string | null;
  bank: Bank | null;
  no_rek: string | null;
  status: "aktif" | "nonaktif";
};

export const KOLOM_KARYAWAN =
  "id, id_karyawan, nama, email, dso, jabatan, no_hp, tanggal_masuk, bank, no_rek, status";

// Saran ID berikutnya: prefiks dan lebar angka mengikuti ID terbesar (KRY001 → KRY002).
export function saranIdBerikutnya(daftarId: readonly string[]): string {
  let prefiks = "KRY";
  let lebar = 3;
  let maks = 0;
  for (const id of daftarId) {
    const cocok = /^([A-Z]*)(\d+)$/.exec(id.trim().toUpperCase());
    if (!cocok) continue;
    const angka = Number(cocok[2]);
    if (angka > maks) {
      maks = angka;
      prefiks = cocok[1];
      lebar = cocok[2].length;
    }
  }
  return prefiks + String(maks + 1).padStart(lebar, "0");
}
