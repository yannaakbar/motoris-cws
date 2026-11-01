import { z } from "zod";
import type { StatusKpi } from "@/lib/validasi/realisasi";

export const KOMPONEN_INSENTIF = [
  "insentif_ec_p1",
  "insentif_ec_p2",
  "insentif_ec_gdp",
  "insentif_omset",
  "insentif_call",
  "insentif_kopi",
  "insentif_hk",
] as const;
export type KomponenInsentif = (typeof KOMPONEN_INSENTIF)[number];

/** Komponen insentif → kode KPI di aturan_insentif. */
export const KPI_KOMPONEN: Record<KomponenInsentif, "ec_p1" | "ec_p2" | "ec_gdp" | "omset" | "call" | "kopi" | "hk"> = {
  insentif_ec_p1: "ec_p1",
  insentif_ec_p2: "ec_p2",
  insentif_ec_gdp: "ec_gdp",
  insentif_omset: "omset",
  insentif_call: "call",
  insentif_kopi: "kopi",
  insentif_hk: "hk",
};

export const LABEL_KOMPONEN: Record<KomponenInsentif, string> = {
  insentif_ec_p1: "EC P1",
  insentif_ec_p2: "EC P2",
  insentif_ec_gdp: "EC GDP",
  insentif_omset: "Omset",
  insentif_call: "Call",
  insentif_kopi: "Kopi",
  insentif_hk: "HK",
};

export const KOLOM_INSENTIF =
  "id, periode_id, karyawan_id, status_kpi, insentif_ec_p1, insentif_ec_p2, insentif_ec_gdp, insentif_omset, insentif_call, insentif_kopi, insentif_hk, total, status_bayar, dibayar_pada, bulan, tahun, tgl_selesai, periode_selesai, status_kpi_sekarang, kedaluwarsa, status_slip, sumber" as const;

export type BarisInsentif = Record<KomponenInsentif, number> & {
  id: string;
  periode_id: string;
  karyawan_id: string;
  status_kpi: StatusKpi;
  total: number;
  status_bayar: "belum" | "sudah";
  dibayar_pada: string | null;
  bulan: number;
  tahun: number;
  tgl_selesai: string;
  periode_selesai: boolean;
  status_kpi_sekarang: StatusKpi | null;
  kedaluwarsa: boolean | null;
  status_slip: "draft" | "final" | "dibayar" | null;
  /** migrasi = arsip v1.3 dari sheet: hanya-baca, status bayar hanya berubah lewat slip gaji. */
  sumber: "sistem" | "migrasi";
};

/** Hasil generate_insentif. */
export type HasilGenerate = { dibuat: number; ditimpa: number; dilewati: number; peringatan: string | null };

const id = (pesan: string) => z.string().uuid({ message: pesan });

const skemaAlasan = z
  .string({ message: "Alasan wajib diisi" })
  .trim()
  .min(3, { message: "Alasan wajib diisi (min. 3 karakter)" })
  .max(200, { message: "Alasan maksimal 200 karakter" });

export const skemaGenerateInsentif = z.object({
  periode_id: id("Periode tidak valid"),
  karyawan_id: id("Motoris tidak valid").nullable(),
  timpa: z.boolean(),
});
export type InputGenerateInsentif = z.input<typeof skemaGenerateInsentif>;

export const skemaTandaiDibayar = z.object({
  ids: z.array(id("Insentif tidak valid")).min(1, { message: "Pilih minimal satu insentif" }).max(500, { message: "Terlalu banyak insentif dipilih" }),
  tanggal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Tanggal bayar tidak valid" }),
});
export type InputTandaiDibayar = z.input<typeof skemaTandaiDibayar>;

export const skemaAlasanInsentif = z.object({
  id: id("Insentif tidak valid"),
  alasan: skemaAlasan,
});
export type InputAlasanInsentif = z.input<typeof skemaAlasanInsentif>;
