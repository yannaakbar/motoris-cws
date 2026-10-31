import { z } from "zod";
import { formatPeriode } from "@/lib/format";
import { KODE_KPI, type KodeKpi } from "./target";

export const RUPIAH_MAKS = 1_000_000_000_000;
export const HK_PRATINJAU_MAKS = 31;

const skemaId = (pesan: string) => z.string().uuid({ message: pesan });

// ---------- Parameter gaji (keputusan No. 16) ----------

export const FIELD_RUPIAH_GAJI = [
  { kunci: "gaji_pokok_harian", label: "Gaji pokok harian" },
  { kunci: "uang_bensin_harian", label: "Uang bensin harian" },
  { kunci: "uang_makan_harian", label: "Uang makan harian" },
  { kunci: "tunjangan_tetap", label: "Tunjangan tetap" },
  { kunci: "dasar_upah_bpjs", label: "Dasar upah BPJS" },
  { kunci: "jaminan", label: "Jaminan" },
  { kunci: "biaya_transfer_non_bca", label: "Biaya transfer non-BCA" },
] as const;

export const FIELD_PERSEN_GAJI = [
  { kunci: "persen_bpjs_tk", label: "% BPJS Ketenagakerjaan" },
  { kunci: "persen_bpjs_kes", label: "% BPJS Kesehatan" },
] as const;

type KunciRupiah = (typeof FIELD_RUPIAH_GAJI)[number]["kunci"];
type KunciPersen = (typeof FIELD_PERSEN_GAJI)[number]["kunci"];

// Rupiah bulat ≥ 0 dari teks angka (form menyimpan digit saja).
const skemaRupiah = (label: string) =>
  z
    .string({ message: `${label} wajib diisi` })
    .trim()
    .refine((v) => v !== "", { message: `${label} wajib diisi` })
    .refine((v) => /^\d+$/.test(v), { message: `${label} harus Rupiah bulat ≥ 0` })
    .transform(Number)
    .refine((v) => Number.isSafeInteger(v) && v <= RUPIAH_MAKS, { message: `${label} terlalu besar` });

// Persen 0–100, maksimal 2 desimal; koma atau titik desimal.
const skemaPersen = (label: string) =>
  z
    .string({ message: `${label} wajib diisi` })
    .trim()
    .refine((v) => v !== "", { message: `${label} wajib diisi` })
    .refine((v) => /^\d{1,3}([.,]\d{1,2})?$/.test(v), { message: `${label} angka 0–100, maksimal 2 desimal` })
    .transform((v) => Number(v.replace(",", ".")))
    .refine((v) => v <= 100, { message: `${label} maksimal 100` });

const fieldNilaiGaji = {
  ...(Object.fromEntries(FIELD_RUPIAH_GAJI.map((f) => [f.kunci, skemaRupiah(f.label)])) as Record<KunciRupiah, ReturnType<typeof skemaRupiah>>),
  ...(Object.fromEntries(FIELD_PERSEN_GAJI.map((f) => [f.kunci, skemaPersen(f.label)])) as Record<KunciPersen, ReturnType<typeof skemaPersen>>),
};

export const skemaNilaiGaji = z.object(fieldNilaiGaji);

export const skemaParameterGaji = z.object({
  bulan: z
    .string({ message: "Bulan slip wajib dipilih" })
    .regex(/^(1[0-2]|[1-9])$/, { message: "Bulan slip wajib dipilih" })
    .transform(Number),
  tahun: z
    .string({ message: "Tahun slip wajib diisi" })
    .trim()
    .regex(/^\d{4}$/, { message: "Tahun 4 digit, mis. 2026" })
    .transform(Number)
    .refine((v) => v >= 2020 && v <= 2100, { message: "Tahun 2020–2100" }),
  ...fieldNilaiGaji,
});

export type InputParameterGaji = z.input<typeof skemaParameterGaji>;
export type DataParameterGaji = z.output<typeof skemaParameterGaji>;
export type InputNilaiGaji = z.input<typeof skemaNilaiGaji>;

export const skemaIdParameter = skemaId("Parameter gaji tidak valid");

export const skemaPratinjau = z
  .object({
    parameter_id: skemaIdParameter.optional(),
    nilai: skemaNilaiGaji.optional(),
    hk_aktual: z
      .string({ message: "HK aktual wajib diisi" })
      .trim()
      .regex(/^\d{1,2}$/, { message: `HK aktual bilangan bulat 0–${HK_PRATINJAU_MAKS}` })
      .transform(Number)
      .refine((v) => v <= HK_PRATINJAU_MAKS, { message: `HK aktual bilangan bulat 0–${HK_PRATINJAU_MAKS}` }),
    bank_bca: z.boolean({ message: "Pilih bank" }),
  })
  .refine((d) => !!d.parameter_id !== !!d.nilai, { message: "Pratinjau tidak valid" });

export type InputPratinjau = z.input<typeof skemaPratinjau>;

// Hasil public._komponen_slip.
export type KomponenSlip = {
  hk_aktual: number;
  bank_bca: boolean;
  gaji_pokok: number;
  uang_bensin: number;
  uang_makan: number;
  tunjangan_tetap: number;
  total_penerimaan: number;
  bpjs_tk: number;
  bpjs_kes: number;
  jaminan: number;
  biaya_transfer: number;
  total_potongan: number;
  diterima: number;
};

// Baris public.v_parameter_gaji.
export type BarisParameterGaji = {
  id: string;
  berlaku_mulai: string;
  bulan: number;
  tahun: number;
  gaji_pokok_harian: number;
  uang_bensin_harian: number;
  uang_makan_harian: number;
  tunjangan_tetap: number;
  dasar_upah_bpjs: number;
  persen_bpjs_tk: number;
  persen_bpjs_kes: number;
  jaminan: number;
  biaya_transfer_non_bca: number;
  dibuat_pada: string;
  jumlah_slip: number;
  berlaku_slip_ini: boolean;
};

export const KOLOM_PARAMETER_GAJI =
  "id, berlaku_mulai, bulan, tahun, gaji_pokok_harian, uang_bensin_harian, uang_makan_harian, tunjangan_tetap, dasar_upah_bpjs, persen_bpjs_tk, persen_bpjs_kes, jaminan, biaya_transfer_non_bca, dibuat_pada, jumlah_slip, berlaku_slip_ini";

/** (12, 2026) → "Mulai slip Desember 2026" */
export function labelBerlakuSlip(bulan: number, tahun: number): string {
  return `Mulai slip ${formatPeriode(bulan, tahun)}`;
}

/** Persen dari DB (3 → "3", 1.5 → "1,5"). */
export function formatPersen(nilai: number): string {
  return nilai.toLocaleString("id-ID", { maximumFractionDigits: 2 });
}

/** Kolom berlaku_mulai: selalu tanggal 1 bulan slip. */
export function tanggalBerlaku(bulan: number, tahun: number): string {
  return `${tahun}-${String(bulan).padStart(2, "0")}-01`;
}

// ---------- Aturan insentif ----------

const skemaNominal = z
  .string({ message: "Nominal wajib diisi" })
  .trim()
  .refine((v) => /^\d+$/.test(v), { message: "Nominal harus Rupiah bulat ≥ 0" })
  .transform(Number)
  .refine((v) => Number.isSafeInteger(v) && v <= RUPIAH_MAKS, { message: "Nominal terlalu besar" });

export const skemaAturanInsentif = z.object({
  periode_id: skemaId("Periode tidak valid").nullable(),
  aturan: z
    .array(z.object({ kpi: z.enum(KODE_KPI), nominal: skemaNominal, is_penentu: z.boolean() }))
    .length(KODE_KPI.length, { message: "Aturan harus berisi 7 KPI" })
    .refine((a) => new Set(a.map((x) => x.kpi)).size === KODE_KPI.length, { message: "Setiap KPI hanya sekali" })
    .refine((a) => a.some((x) => x.is_penentu), { message: "Minimal satu KPI penentu lolos" }),
});

export type InputAturanInsentif = z.input<typeof skemaAturanInsentif>;

export const skemaHapusAturan = z.object({ periode_id: skemaId("Periode tidak valid") });

export type BarisAturan = { periode_id: string | null; kpi: KodeKpi; nominal: number; is_penentu: boolean };
export type AturanKpi = { nominal: number; is_penentu: boolean };
export type PeriodeTerdampak = { id: string; bulan: number; tahun: number };

export type PeriodeAturan = { id: string; bulan: number; tahun: number; status: "aktif" | "nonaktif" | "ditutup" };

// ---------- Setting umum ----------

const teksOpsional = (label: string, maks: number) =>
  z
    .string()
    .trim()
    .max(maks, { message: `${label} maksimal ${maks} karakter` })
    .transform((v) => (v ? v : null));

export const TANPA_NPLUS = "tanpa";

export const skemaSettingUmum = z.object({
  nama_pgl: teksOpsional("Nama PGL", 100),
  produk_nplus_id: z
    .string()
    .refine((v) => v === TANPA_NPLUS || z.string().uuid().safeParse(v).success, { message: "Produk N+ tidak valid" })
    .transform((v) => (v === TANPA_NPLUS ? null : v)),
  nama_pimpinan: teksOpsional("Nama pimpinan", 100),
  jabatan_pimpinan: teksOpsional("Jabatan pimpinan", 100),
});

export type InputSettingUmum = z.input<typeof skemaSettingUmum>;

export type SettingUmum = {
  nama_pgl: string | null;
  produk_nplus_id: string | null;
  nama_pimpinan: string | null;
  jabatan_pimpinan: string | null;
};

export type ProdukNplus = { id: string; kode: string; nama: string; kategori: "rokok" | "gonusa" };
