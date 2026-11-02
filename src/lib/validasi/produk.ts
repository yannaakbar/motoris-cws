import { z } from "zod";

export type KategoriProduk = "rokok" | "gonusa";
export type PeranKpi = "gdp" | "kopi";

export const ISI_PER_BAL = ["200", "100"] as const;
export const HARGA_MAKS = 100_000_000;

// Field kosong ("") → null.
const teksOpsional = (maks: number, pesan: string) =>
  z
    .string()
    .trim()
    .max(maks, { message: pesan })
    .optional()
    .transform((v) => (v ? v : null));

const teksWajib = (label: string, maks: number) =>
  z
    .string({ message: `${label} wajib diisi` })
    .trim()
    .min(1, { message: `${label} wajib diisi` })
    .max(maks, { message: `${label} maksimal ${maks} karakter` });

// Rupiah bulat > 0. Boleh diketik dengan titik ribuan atau awalan "Rp" ("Rp 22.900").
export const skemaHarga = z
  .string({ message: "Harga wajib diisi" })
  .trim()
  .refine((v) => v !== "", { message: "Harga wajib diisi" })
  .refine((v) => /^(rp\.?\s*)?[\d.\s]+$/i.test(v), { message: "Harga hanya angka Rupiah bulat" })
  .transform((v) => Number(v.replace(/\D/g, "")))
  .refine((v) => Number.isSafeInteger(v) && v > 0, { message: "Harga harus lebih dari 0" })
  .refine((v) => v <= HARGA_MAKS, { message: "Harga terlalu besar" });

export const skemaTanggal = (label: string) =>
  z
    .string({ message: `${label} wajib diisi` })
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: `${label} wajib diisi` })
    .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), { message: `${label} tidak valid` });

const skemaUrutan = z
  .string()
  .trim()
  .optional()
  .refine((v) => !v || /^\d{1,4}$/.test(v), { message: "Urutan angka 0–9999" })
  .transform((v) => (v ? Number(v) : 0));

const fieldHargaAwal = {
  harga: skemaHarga,
  berlaku_mulai: skemaTanggal("Tanggal berlaku"),
};

// ---------- Rokok ----------
const dasarRokok = z.object({
  kode: z
    .string()
    .trim()
    .toUpperCase()
    .max(20, { message: "Kode maksimal 20 karakter" })
    .refine((v) => v === "" || /^[A-Z0-9_-]+$/.test(v), { message: "Kode hanya huruf, angka, - atau _" })
    .optional()
    .transform((v) => (v ? v : null)),
  nama: teksWajib("Nama", 100),
  nama_cetak: teksOpsional(100, "Nama cetak maksimal 100 karakter"),
  isi_per_bal: z
    .union([z.enum(ISI_PER_BAL, { message: "Isi per bal 200 atau 100 bks" }), z.literal("")])
    .optional()
    .transform((v) => (v ? Number(v) : null)),
  is_flat: z.boolean(),
  flat_per_motoris: z.string().trim().optional(),
  flat_total_gudang: z.string().trim().optional(),
  gdp: z.boolean(),
  // Brand prioritas (keputusan No. 23): "" = bukan prioritas.
  prioritas: z
    .union([z.enum(["p1", "p2"], { message: "Prioritas P1, P2, atau bukan prioritas" }), z.literal("")])
    .optional()
    .transform((v) => (v ? v : null)),
  urutan: skemaUrutan,
});

type DataDasarRokok = z.output<typeof dasarRokok>;

// Flat per motoris wajib (angka ≥ 0) bila produk flat. Flat total gudang opsional (keputusan No. 32).
// Keduanya dikosongkan bila tidak flat, agar mematikan flat tidak melanggar constraint produk_flat_total_gudang_flat.
function rapikanFlat<T extends DataDasarRokok>(d: T, ctx: z.RefinementCtx) {
  if (!d.is_flat) return { ...d, flat_per_motoris: null, flat_total_gudang: null };
  const teks = d.flat_per_motoris ?? "";
  if (!/^\d{1,5}$/.test(teks)) {
    ctx.addIssue({ code: "custom", path: ["flat_per_motoris"], message: "Flat per motoris wajib angka ≥ 0" });
    return z.NEVER;
  }
  const teksTotal = d.flat_total_gudang ?? "";
  if (teksTotal !== "" && (!/^\d{1,7}$/.test(teksTotal) || Number(teksTotal) > 1_000_000)) {
    ctx.addIssue({ code: "custom", path: ["flat_total_gudang"], message: "Flat total gudang harus angka 0–1.000.000" });
    return z.NEVER;
  }
  return { ...d, flat_per_motoris: Number(teks), flat_total_gudang: teksTotal === "" ? null : Number(teksTotal) };
}

export const skemaRokok = dasarRokok.transform(rapikanFlat);
export const skemaRokokBaru = dasarRokok.extend(fieldHargaAwal).transform(rapikanFlat);

export type InputRokok = z.input<typeof skemaRokokBaru>;
export type DataRokok = z.output<typeof skemaRokok>;
export type DataRokokBaru = z.output<typeof skemaRokokBaru>;

// ---------- Gonusa ----------
const dasarGonusa = z.object({
  nama: teksWajib("Nama", 100),
  sub_kategori: teksOpsional(50, "Sub-kategori maksimal 50 karakter"),
  satuan: teksWajib("Satuan", 30),
  kopi: z.boolean(),
  urutan: skemaUrutan,
});

export const skemaGonusa = dasarGonusa;
export const skemaGonusaBaru = dasarGonusa.extend(fieldHargaAwal);

export type InputGonusa = z.input<typeof skemaGonusaBaru>;
export type DataGonusa = z.output<typeof skemaGonusa>;
export type DataGonusaBaru = z.output<typeof skemaGonusaBaru>;

// ---------- Harga ----------
export const skemaIdProduk = z.string().uuid({ message: "Produk tidak valid" });

export const skemaUbahHarga = z.object({
  produk_id: skemaIdProduk,
  harga: skemaHarga,
  berlaku_mulai: skemaTanggal("Tanggal berlaku"),
});

export const skemaKoreksiHarga = z.object({
  harga_id: z.string().uuid({ message: "Riwayat harga tidak valid" }),
  harga: skemaHarga,
  berlaku_mulai: skemaTanggal("Tanggal berlaku"),
  alasan: z
    .string({ message: "Alasan koreksi wajib diisi" })
    .trim()
    .min(3, { message: "Alasan koreksi wajib diisi (min. 3 karakter)" })
    .max(200, { message: "Alasan maksimal 200 karakter" }),
});

export type InputUbahHarga = z.input<typeof skemaUbahHarga>;
export type InputKoreksiHarga = z.input<typeof skemaKoreksiHarga>;

// ---------- Baris data ----------
// Baris tabel (kolom dari public.v_produk_harga_berlaku).
export type BarisProduk = {
  id: string;
  kode: string;
  nama: string;
  nama_cetak: string | null;
  kategori: KategoriProduk;
  sub_kategori: string | null;
  satuan: string;
  isi_per_bal: number | null;
  is_flat: boolean;
  flat_per_motoris: number | null;
  flat_total_gudang: number | null;
  peran_kpi: PeranKpi | null;
  prioritas: "p1" | "p2" | null;
  urutan: number;
  is_active: boolean;
  harga_berlaku: number | null;
};

export const KOLOM_PRODUK =
  "id, kode, nama, nama_cetak, kategori, sub_kategori, satuan, isi_per_bal, is_flat, flat_per_motoris, flat_total_gudang, peran_kpi, prioritas, urutan, is_active, harga_berlaku";

export type BarisRiwayatHarga = {
  id: string;
  harga: number;
  berlaku_mulai: string;
  dibuat_pada: string;
  pembuat: string | null;
};

/** Peran KPI yang dikelola di halaman kategori ini. */
export const PERAN_KATEGORI: Record<KategoriProduk, PeranKpi> = { rokok: "gdp", gonusa: "kopi" };
export const LABEL_PERAN: Record<PeranKpi, string> = { gdp: "EC GDP", kopi: "KPI Kopi" };
